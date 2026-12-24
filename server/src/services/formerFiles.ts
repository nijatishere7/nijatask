import { LIMITS } from '../config/limits';
import type { IAttachment } from '../models/Attachment';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import { approvedMentorId, type UserDoc } from '../models/User';
import { HttpError } from '../utils/http';
import { storage } from './storage';
import { destroyFile, usedSpace } from './uploadQuota';

/**
 * Files the user handed in on tasks of a mentor they are no longer with. They still take up the user's space, but the user
 * cannot reach the tasks any more. A file that is used anywhere else too is left out.
 */
const findFormerFiles = async (user: UserDoc): Promise<IAttachment[]> => {
  const rows = await TaskProgress.find({ menteeId: user._id, 'attachments.0': { $exists: true } }).select('taskId attachments').lean();
  const formerTasks = await Task.distinct('_id', { _id: { $in: rows.map((r) => r.taskId) }, mentorId: { $ne: approvedMentorId(user) } });
  const former = new Set(formerTasks.map(String));
  const formerRows = rows.filter((r) => former.has(String(r.taskId)));

  const files = new Map(formerRows.flatMap((r) => r.attachments).map((a) => [a.publicId, a]));
  const used = { 'attachments.publicId': { $in: [...files.keys()] } };
  const elsewhere = await Promise.all([
    Task.distinct('attachments.publicId', used),
    TaskProgress.distinct('attachments.publicId', { ...used, _id: { $nin: formerRows.map((r) => r._id) } }),
  ]);
  for (const publicId of elsewhere.flat()) files.delete(publicId);
  return [...files.values()];
};

/** For the Files card of the Profile page. `formerFiles` can be above 0 with 0 bytes: see deleteFormerFiles. */
export const fileSpace = async (user: UserDoc) => {
  const former = await findFormerFiles(user);
  return {
    usedBytes: await usedSpace({ userId: user._id }),
    limitBytes: LIMITS.fileBytesPerUser,
    formerFiles: former.length,
    formerBytes: await usedSpace({ userId: user._id, publicId: { $in: former.map((f) => f.publicId) } }),
  };
};

/** Deletes them; the text of the submissions stays. One failure does not stop the rest. */
export const deleteFormerFiles = async (user: UserDoc): Promise<void> => {
  if (!storage.enabled) throw new HttpError(503, 'File uploads are not enabled yet');
  let failed = 0;
  for (const { publicId, kind } of await findFormerFiles(user)) {
    try {
      // The file first: after an interruption the submission still names it, so the next try finds it again
      await destroyFile(publicId, kind);
      await TaskProgress.updateMany({ menteeId: user._id, 'attachments.publicId': publicId }, { $pull: { attachments: { publicId } } });
    } catch (err) {
      failed++;
      console.error('[storage] could not delete:', publicId, err);
    }
  }
  if (failed > 0) throw new HttpError(503, 'Some files could not be deleted. Try again in a few minutes.');
};
