import type { Types } from 'mongoose';
import User, { type UserDoc } from '../models/User';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import Notification from '../models/Notification';
import PushSubscription from '../models/PushSubscription';
import Upload from '../models/Upload';
import type { IAttachment } from '../models/Attachment';
import { releaseFiles } from './attachments';
import { deleteUserFiles } from './cleanup';
import { closeGroup } from './groups';

/** Every token signed for this user so far stops working */
export const endSessions = async (userId: Types.ObjectId): Promise<void> => {
  await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
};

/** The tasks that go with the account: made by the user, given by them as a mentor, or private tasks given to them */
export const ownedTasksFilter = (userId: Types.ObjectId) => ({
  $or: [{ creatorId: userId }, { mentorId: userId }, { assignedToId: userId }],
});

/**
 * Deletes what the database holds about the user, except the user itself, and returns the files that were on it.
 * Group tasks of other mentors stay. Their memberIds keep the bare ID on purpose: an empty list means "the whole group".
 * Comments and history the user wrote in someone else's progress are on tasks they mentored, which are deleted here.
 */
const removeData = async (userId: Types.ObjectId): Promise<IAttachment[]> => {
  const tasks = await Task.find(ownedTasksFilter(userId)).select('attachments');
  const taskIds = tasks.map((t) => t._id);
  const progressFilter = { $or: [{ taskId: { $in: taskIds } }, { menteeId: userId }] };
  const rows = await TaskProgress.find(progressFilter).select('attachments');

  await TaskProgress.deleteMany(progressFilter);
  await Notification.deleteMany({ $or: [{ userId }, { actorId: userId }, { taskId: { $in: taskIds } }] });
  await PushSubscription.deleteMany({ userId });
  await Task.deleteMany({ _id: { $in: taskIds } });
  await User.updateMany({ mentorId: userId }, { $set: { mentorId: null, mentorLinkStatus: 'none' } });

  return [...tasks.flatMap((t) => t.attachments), ...rows.flatMap((r) => r.attachments)];
};

/**
 * Removes the account and everything about the user. A mentor's group is closed first.
 * Every step can be repeated and the user goes last: after an interruption they can sign in and delete again.
 */
export const deleteAccount = async (user: UserDoc): Promise<void> => {
  // First, so that other devices stop writing
  await endSessions(user._id);
  // Does nothing for someone without a group
  await closeGroup(user, { deletingAccount: true });
  // Files after the database: a storage error must not stop the deletion
  await releaseFiles(await removeData(user._id));
  await deleteUserFiles(user._id);
  // A request that was already running on another device may have written while the files were being deleted
  await releaseFiles(await removeData(user._id));
  // Rows of uploads that never finished, or whose file could not be deleted: the daily cleanup finds such a file without its row
  await Upload.deleteMany({ userId: user._id });
  await User.deleteOne({ _id: user._id });
};
