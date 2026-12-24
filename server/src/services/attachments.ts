import { randomUUID } from 'node:crypto';
import type { Types } from 'mongoose';
import { z } from 'zod';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import Upload from '../models/Upload';
import type { IAttachment } from '../models/Attachment';
import { LIMITS } from '../config/limits';
import { counter } from '../utils/counter';
import { HttpError } from '../utils/http';
import { demoReadOnly } from '../middleware/demo';
import { storage, type FileKind } from './storage';
import { destroyFile, mayStay, quotaFull, rowForAttaching } from './uploadQuota';

/**
 * Allowed files: extension → kind and the MIME types a browser can send. Everything else (exe, js, html, zip...) is rejected.
 * Only new files are checked: a ZIP attached when it was still allowed stays and can be downloaded.
 */
const FILE_RULES: Record<string, { kind: FileKind; mimes: string[] }> = {
  jpg: { kind: 'image', mimes: ['image/jpeg'] },
  jpeg: { kind: 'image', mimes: ['image/jpeg'] },
  png: { kind: 'image', mimes: ['image/png'] },
  webp: { kind: 'image', mimes: ['image/webp'] },
  mp4: { kind: 'video', mimes: ['video/mp4'] },
  webm: { kind: 'video', mimes: ['video/webm'] },
  mov: { kind: 'video', mimes: ['video/quicktime'] },
  pdf: { kind: 'raw', mimes: ['application/pdf'] },
  doc: { kind: 'raw', mimes: ['application/msword'] },
  docx: { kind: 'raw', mimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'] },
  ppt: { kind: 'raw', mimes: ['application/vnd.ms-powerpoint'] },
  pptx: { kind: 'raw', mimes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'] },
  xls: { kind: 'raw', mimes: ['application/vnd.ms-excel'] },
  xlsx: { kind: 'raw', mimes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'] },
};

const MB = 1024 * 1024;
export const SIZE_LIMITS: Record<FileKind, number> = { image: LIMITS.fileBytes, video: LIMITS.videoBytes, raw: LIMITS.fileBytes };
export const MAX_FILES = 5;
export const FOLDER = 'nijatask';

/** Cloudinary image/video formats (jpeg → jpg) */
const FORMATS: Record<'image' | 'video', string[]> = { image: ['jpg', 'png', 'webp'], video: ['mp4', 'webm', 'mov'] };

const extOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');
const kindLabel: Record<FileKind, string> = { image: 'Image', video: 'Video', raw: 'Document' };
const mbText = (bytes: number) => `${Math.round(bytes / MB)} MB`;

/** Rules for the client: the form runs the same check before uploading */
export const uploadConfig = () => ({
  enabled: storage.enabled,
  maxFiles: MAX_FILES,
  limits: SIZE_LIMITS,
  bytesPerUser: LIMITS.fileBytesPerUser,
  extensions: Object.fromEntries(Object.entries(FILE_RULES).map(([ext, r]) => [ext, r.kind])),
});

/** Determines the kind from file name and MIME; 400 for a disallowed file */
export const ruleFor = (name: string, mime: string): { ext: string; kind: FileKind } => {
  const ext = extOf(name);
  const rule = FILE_RULES[ext];
  if (!rule) {
    throw new HttpError(400, `"${name}" is not an accepted file. Allowed types: ${Object.keys(FILE_RULES).join(', ')}`);
  }
  // Some browsers send no MIME; if one is sent, it must match the extension
  if (mime && !rule.mimes.includes(mime.toLowerCase())) {
    throw new HttpError(400, `The type of "${name}" does not match its extension`);
  }
  return { ext, kind: rule.kind };
};

export const checkSize = (name: string, kind: FileKind, bytes: number) => {
  if (bytes > SIZE_LIMITS[kind]) {
    throw new HttpError(400, `"${name}" is too large. ${kindLabel[kind]} can be at most ${mbText(SIZE_LIMITS[kind])}`);
  }
};

/** Each user's files live in their own folder: you cannot "attach" someone else's file */
export const userPrefix = (userId: unknown) => `${FOLDER}/${String(userId)}/`;
export const newPublicId = (userId: unknown, ext: string, kind: FileKind) =>
  `${userPrefix(userId)}${randomUUID()}${kind === 'raw' ? `.${ext}` : ''}`;

export const formatsFor = (kind: FileKind) => (kind === 'raw' ? [] : FORMATS[kind]);

const cleanName = (name: string) => name.replace(/[\u0000-\u001f\u007f/\\]/g, '').trim().slice(0, 150) || 'file';

export const attachmentRefSchema = z.object({
  publicId: z.string({ message: 'File reference is invalid' }).min(1).max(300),
  kind: z.enum(['image', 'video', 'raw'], { message: 'File type is invalid' }),
  name: z.string({ message: 'File name is invalid' }).trim().min(1).max(200),
});
export const attachmentListSchema = z
  .array(attachmentRefSchema)
  .max(MAX_FILES, { message: `You can attach at most ${MAX_FILES} files` });
export type AttachmentRef = z.infer<typeof attachmentRefSchema>;

const lookUps = counter(3600_000);

/** `googleId` is missing for users without a Google sign-in, such as the demo accounts */
type Uploader = { _id: Types.ObjectId; googleId?: string; isDemo?: boolean };

/**
 * One user must not use up the look-ups Cloudinary allows for everybody, for example with invented file names.
 * Counted per Google account: a deleted account that signs up again has a new ID, but no new look-ups.
 */
const countLookUp = async (user: Uploader): Promise<void> => {
  const { totalHits } = await lookUps.increment(user.googleId ?? String(user._id));
  if (totalHits > LIMITS.fileLookUpsPerHour) throw new HttpError(429, 'Too many files attached in an hour. Try again in a little while');
};

const lookUp = (publicId: string, kind: FileKind) =>
  storage.inspect(publicId, kind).catch((err) => {
    console.error('[storage] could not look up:', publicId, err);
    throw new HttpError(503, "The file storage isn't answering right now. Try again in a few minutes.");
  });

/**
 * Turns the list sent by the client into verified files.
 * Ones already in the document stay as they are; new ones are checked on Cloudinary (existence, real size, format, the user's quota).
 * Demo accounts cannot add new files.
 */
export const resolveAttachments = async (
  user: Uploader,
  refs: AttachmentRef[],
  existing: IAttachment[] = []
): Promise<IAttachment[]> => {
  const unique = [...new Map(refs.map((r) => [r.publicId, r])).values()];
  if (unique.length > MAX_FILES) throw new HttpError(400, `You can attach at most ${MAX_FILES} files`);

  const result: IAttachment[] = [];
  for (const ref of unique) {
    const kept = existing.find((a) => a.publicId === ref.publicId);
    if (kept) {
      result.push(kept);
      continue;
    }
    if (user.isDemo) throw demoReadOnly();
    if (!storage.enabled) throw new HttpError(503, 'File uploads are not enabled yet');
    if (!ref.publicId.startsWith(userPrefix(user._id))) throw new HttpError(400, 'File not found or it does not belong to you');

    const { ext, kind } = ruleFor(ref.name, '');
    if (kind !== ref.kind || (kind === 'raw' && extOf(ref.publicId) !== ext)) {
      throw new HttpError(400, `The type of "${ref.name}" is not accepted`);
    }
    // Before the row is made: a refused request must not leave one
    await countLookUp(user);
    // Before the file is looked up: if it is destroyed from here on, this row is gone and mayStay says no
    const row = await rowForAttaching({ publicId: ref.publicId, userId: user._id, kind });
    // Signed for another kind: such a file has other limits than the ones it was let in with
    if (row.kind !== kind) throw new HttpError(400, `The type of "${ref.name}" is not accepted`);
    const info = await lookUp(ref.publicId, kind);
    if (!info) {
      await Upload.deleteOne({ _id: row._id, declared: 0 });
      throw new HttpError(400, `"${ref.name}" was not uploaded. Try again`);
    }
    if (info.bytes > SIZE_LIMITS[kind] || (kind !== 'raw' && !FORMATS[kind].includes(info.format))) {
      await releaseFiles([{ publicId: ref.publicId, kind }]);
      checkSize(ref.name, kind, info.bytes);
      throw new HttpError(400, `The format of "${ref.name}" is not accepted`);
    }
    // The notification with the real size may come later, or never
    if (!(await mayStay(row, info.bytes))) {
      await releaseFiles([{ publicId: ref.publicId, kind }]);
      throw quotaFull();
    }
    result.push({
      publicId: ref.publicId,
      kind,
      name: cleanName(ref.name),
      size: info.bytes,
      format: kind === 'raw' ? ext : info.format,
      uploadedBy: user._id,
      at: new Date(),
    });
  }
  return result;
};

/** For the client: a time-limited view and download link for each file (only called in responses sent to authorized users) */
export const serializeAttachments = (list: IAttachment[] | undefined | null, ttlS?: number) =>
  (list ?? []).map((a) => ({
    publicId: a.publicId,
    kind: a.kind,
    name: a.name,
    size: a.size,
    format: a.format,
    url: storage.enabled ? storage.url(a.publicId, a.kind, a.format, false, ttlS) : '',
    downloadUrl: storage.enabled ? storage.url(a.publicId, a.kind, a.format, true, ttlS) : '',
  }));

/** Is the file still part of any task or submission? */
export const isFileUsed = async (publicId: string): Promise<boolean> =>
  Boolean(
    (await Task.exists({ 'attachments.publicId': publicId })) ||
      (await TaskProgress.exists({ 'attachments.publicId': publicId }))
  );

/** Deletes files from Cloudinary that no task/submission uses any more (series copies may share a file) */
export const releaseFiles = async (list: Pick<IAttachment, 'publicId' | 'kind'>[]): Promise<void> => {
  if (!storage.enabled) return;
  for (const a of list) {
    if (await isFileUsed(a.publicId)) continue;
    // If deletion fails, the task operation does not stop; the file is left orphaned and keeps counting towards the quota
    await destroyFile(a.publicId, a.kind).catch((err) => console.error('[storage] could not delete:', a.publicId, err));
  }
};

/** Files removed from the list */
export const removedFrom = (before: IAttachment[], after: IAttachment[]) =>
  before.filter((a) => !after.some((b) => b.publicId === a.publicId));

/**
 * Cloudinary's report of a finished upload. The declared size is replaced by the real one, and the file is destroyed
 * if it breaks a limit after all. Without a row nothing happens; an attached file is never destroyed. Safe to repeat.
 */
export const confirmUpload = async (file: { publicId: string; kind: FileKind; bytes: number }): Promise<void> => {
  const { publicId, kind, bytes } = file;
  if (!publicId.startsWith(`${FOLDER}/`)) return;
  const row = await Upload.findOne({ publicId });
  if (!row) return;
  // Sent as another kind than signed for: it can never be attached
  if (kind !== row.kind) return destroyFile(publicId, kind);

  const stays = await mayStay(row, bytes);
  if ((stays && bytes <= SIZE_LIMITS[kind]) || (await isFileUsed(publicId))) return;
  await destroyFile(publicId, kind);
};
