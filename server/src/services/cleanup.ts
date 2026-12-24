import type { Types } from 'mongoose';
import Notification from '../models/Notification';
import PushSubscription from '../models/PushSubscription';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import Upload from '../models/Upload';
import User from '../models/User';
import { storage, type FileKind, type StoredFile } from './storage';
import { FOLDER, SIZE_LIMITS, isFileUsed, releaseFiles } from './attachments';
import { destroyFile } from './uploadQuota';

/** Do not touch freshly uploaded files whose form has not been submitted yet */
export const ORPHAN_GRACE_MS = 24 * 3600 * 1000;
const KINDS: FileKind[] = ['image', 'video', 'raw'];

export interface OrphanFile {
  publicId: string;
  kind: FileKind;
}

/** The files under a prefix, kind by kind. A kind that cannot be listed is logged and left out, the others go on. */
const listByKind = async (prefix: string): Promise<{ kind: FileKind; files: StoredFile[] }[]> => {
  const lists: { kind: FileKind; files: StoredFile[] }[] = [];
  for (const kind of KINDS) {
    try {
      lists.push({ kind, files: await storage.list(prefix, kind) });
    } catch (err) {
      console.error('[cleanup] could not list:', kind, prefix, err);
    }
  }
  return lists;
};

export interface FileProblems {
  /**
   * Files no task or submission uses that are older than 24 hours or break a size limit (Cloudinary cannot enforce one),
   * and files sent as another kind than signed for
   */
  orphans: OrphanFile[];
  /** Upload rows older than 24 hours without a file: the upload was cancelled or failed */
  missing: string[];
  /** Real sizes that differ from the row */
  sizes: { publicId: string; bytes: number }[];
  /** Kinds that could not be listed */
  unlisted: number;
}

/** Compares the stored files with the Upload rows; changes nothing */
export const findFileProblems = async (now = Date.now()): Promise<FileProblems> => {
  const cutoff = now - ORPHAN_GRACE_MS;
  const lists = await listByKind(`${FOLDER}/`);
  const problems: FileProblems = { orphans: [], missing: [], sizes: [], unlisted: KINDS.length - lists.length };
  // shortcut: all rows at once, fine while the free storage plan limits how many files there can be
  const rows = new Map((await Upload.find().lean()).map((row) => [row.publicId, row]));

  for (const { kind, files } of lists) {
    const stored = new Set(files.map((f) => f.publicId));
    for (const row of rows.values()) {
      if (row.kind === kind && row.createdAt.getTime() <= cutoff && !stored.has(row.publicId)) problems.missing.push(row.publicId);
    }
    for (const { publicId, createdAt, bytes } of files) {
      const row = rows.get(publicId);
      const suspect = createdAt.getTime() <= cutoff || bytes > SIZE_LIMITS[kind];
      if ((row && row.kind !== kind) || (suspect && !(await isFileUsed(publicId)))) problems.orphans.push({ publicId, kind });
      else if (row && row.bytes !== bytes) problems.sizes.push({ publicId, bytes });
    }
  }
  return problems;
};

/** Deletes the files; one failure does not stop the rest */
export const deleteFiles = async (files: OrphanFile[]): Promise<{ deleted: number; failed: number }> => {
  let failed = 0;
  for (const f of files) {
    await destroyFile(f.publicId, f.kind).catch((err) => {
      failed++;
      console.error('[cleanup] could not delete:', f.publicId, err);
    });
  }
  return { deleted: files.length - failed, failed };
};

/** Fixes what findFileProblems found */
export const fixFileProblems = async ({ orphans, missing, sizes, unlisted }: FileProblems): Promise<{ deleted: number; failed: number }> => {
  await Upload.deleteMany({ publicId: { $in: missing } });
  for (const { publicId, bytes } of sizes) await Upload.updateOne({ publicId }, { $set: { bytes } });
  const { deleted, failed } = await deleteFiles(orphans);
  return { deleted, failed: failed + unlisted };
};

/**
 * For account deletion: the user's unused files, however new (also the ones never attached). A storage error is only logged.
 * They are found by their Upload rows: listing them at Cloudinary would use up the hourly allowance all users share.
 * A file without a row is left to the daily cleanup.
 */
export const deleteUserFiles = async (userId: Types.ObjectId): Promise<void> => {
  if (!storage.enabled) return;
  const unused: OrphanFile[] = [];
  for (const { publicId, kind } of await Upload.find({ userId }).lean()) {
    if (!(await isFileUsed(publicId))) unused.push({ publicId, kind });
  }
  await deleteFiles(unused);
};

/**
 * Removes the submissions of tasks that are gone, with their files: one that arrived while the mentor was deleting the task.
 * Nobody can reach them, but the files would count towards the mentee's space for ever.
 */
const removeRowsWithoutTask = async (): Promise<void> => {
  // The rows are read before the tasks: a task always exists before its rows, so a new task cannot look deleted
  const taskIds = (await TaskProgress.distinct('taskId')) as Types.ObjectId[];
  const existing = new Set((await Task.find({ _id: { $in: taskIds } }).select('_id').lean()).map((t) => String(t._id)));
  // Not one of them exists: the collection is empty because a backup is being restored
  if (existing.size === 0) return;

  const gone = { taskId: { $in: taskIds.filter((id) => !existing.has(String(id))) } };
  const rows = await TaskProgress.find({ ...gone, 'attachments.0': { $exists: true } }).select('attachments').lean();
  await TaskProgress.deleteMany(gone);
  await releaseFiles(rows.flatMap((r) => r.attachments));
};

/**
 * Removes what a request that was still running wrote after its user's account was deleted.
 * Only personal tasks: a group task is not left behind (creating one checks the group again at the end).
 * An error anywhere before the deletion stops it, and memberIds keep a bare ID on purpose (services/accounts.ts).
 */
const removeDataWithoutUser = async (): Promise<void> => {
  // The documents are read before the users: an account always exists before what it owns, so a new user cannot look deleted
  const owners = (
    await Promise.all([
      Task.distinct('creatorId', { type: 'personal' }),
      TaskProgress.distinct('menteeId'),
      Notification.distinct('userId'),
      PushSubscription.distinct('userId'),
    ])
  ).flat() as Types.ObjectId[];
  const existing = new Set((await User.find({ _id: { $in: owners } }).select('_id').lean()).map((u) => String(u._id)));
  // Not one of them exists: the collection is empty because a backup is being restored
  if (existing.size === 0) return;

  const gone = owners.filter((id) => !existing.has(String(id)));
  if (gone.length === 0) return;
  await TaskProgress.deleteMany({ menteeId: { $in: gone } });
  await Notification.deleteMany({ userId: { $in: gone } });
  await PushSubscription.deleteMany({ userId: { $in: gone } });
  await Task.deleteMany({ type: 'personal', creatorId: { $in: gone } });
};

/** For the daily cleanup: what requests that overlapped with a deletion have left behind */
export const removeLeftovers = async (): Promise<void> => {
  await removeDataWithoutUser();
  await removeRowsWithoutTask();
};
