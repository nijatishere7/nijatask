import type { Types } from 'mongoose';
import User, { type UserDoc } from '../models/User';
import Task from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import Notification from '../models/Notification';
import { HttpError } from '../utils/http';
import { generateUniqueInviteCode } from '../utils/codes';
import { notify } from './notifications';
import { releaseFiles } from './attachments';

export const INVALID_CODE = 'Code is invalid or has expired';

const SOLO = { mentorId: null, mentorLinkStatus: 'none' } as const;

/** The active mentor behind a group code. The demo group is refused: every visitor sees its code, its members and their emails. */
export const findMentorByCode = async (code: string): Promise<UserDoc> => {
  const mentor = await User.findOne({ role: 'mentor', inviteCode: code, deactivatedAt: null });
  if (!mentor) throw new HttpError(400, INVALID_CODE);
  if (mentor.isDemo) throw new HttpError(400, "This is the demo group and can't be joined.");
  return mentor;
};

/**
 * Call after a mentee was linked to a mentor. closeGroup removes the code before it unlinks the mentees,
 * so a link written too late to be unlinked there finds the code gone and is undone here.
 */
export const confirmJoin = async (menteeId: Types.ObjectId, mentorId: Types.ObjectId, code: string): Promise<boolean> => {
  if (await User.exists({ _id: mentorId, role: 'mentor', inviteCode: code })) return true;
  await User.updateOne({ _id: menteeId, mentorId }, { $set: SOLO });
  return false;
};

/** A solo user becomes a mentor. The check is part of the write, so two requests at once make one group. */
export const createGroup = async (user: UserDoc): Promise<UserDoc> => {
  const created = await User.findOneAndUpdate(
    { _id: user._id, role: 'mentee', mentorLinkStatus: 'none' },
    { $set: { role: 'mentor', mentorId: null, inviteCode: await generateUniqueInviteCode() } },
    { returnDocument: 'after' }
  );
  if (created) return created;
  const isMentor = await User.exists({ _id: user._id, role: 'mentor' });
  throw new HttpError(400, isMentor ? 'You already have a group' : 'Leave your group before you create one');
};

/**
 * The mentor becomes a solo user again. Group and private tasks are deleted; personal tasks are never touched.
 * Every step can be repeated, so after an interruption closing again finishes the job.
 * `deletingAccount`: the notice must not name the mentor, or it would be removed with everything else naming them.
 */
export const closeGroup = async (mentor: UserDoc, { deletingAccount = false } = {}): Promise<UserDoc> => {
  // The code goes first: from here on nobody can join (see confirmJoin)
  await User.updateOne({ _id: mentor._id, role: 'mentor' }, { $unset: { inviteCode: 1 } });

  const linked = { role: 'mentee', mentorId: mentor._id } as const;
  const unlinked: Types.ObjectId[] = [];
  for (const { _id } of await User.find(linked).select('_id')) {
    // One at a time, so that two closes at once tell each mentee only once
    const { modifiedCount } = await User.updateOne({ _id, ...linked }, { $set: SOLO });
    if (modifiedCount > 0) unlinked.push(_id);
  }

  const tasks = await Task.find({ mentorId: mentor._id, type: { $in: ['group', 'private'] } }).select('attachments');
  const taskIds = tasks.map((t) => t._id);
  const rows = await TaskProgress.find({ taskId: { $in: taskIds } }).select('attachments');
  const files = [...tasks.flatMap((t) => t.attachments), ...rows.flatMap((r) => r.attachments)];
  await TaskProgress.deleteMany({ taskId: { $in: taskIds } });
  await Notification.deleteMany({ taskId: { $in: taskIds } });
  await Task.deleteMany({ _id: { $in: taskIds } });

  await User.updateOne({ _id: mentor._id, role: 'mentor', inviteCode: { $exists: false } }, { $set: { role: 'mentee', ...SOLO } });
  // After the database: a storage error must not stop the close
  await releaseFiles(files);
  const who = deletingAccount ? 'Your mentor' : mentor.fullName;
  await notify(unlinked, 'group_closed', `${who} closed the group. Your personal tasks are still here`, null, {
    actorId: deletingAccount ? undefined : mentor._id,
  });
  return (await User.findById(mentor._id))!;
};

/** A mentee leaves the group or cancels a pending request. Task history is kept. */
export const leaveGroup = async (user: UserDoc): Promise<UserDoc> => {
  const before = await User.findOneAndUpdate(
    { _id: user._id, role: 'mentee', mentorLinkStatus: { $in: ['pending', 'approved'] } },
    { $set: SOLO },
    { returnDocument: 'before' }
  );
  if (!before) throw new HttpError(400, 'You are not in a group');
  if (before.mentorLinkStatus === 'approved' && before.mentorId) {
    await notify([before.mentorId], 'mentee_left', `${before.fullName} left your group`, null, { actorId: before._id });
  }
  return (await User.findById(user._id))!;
};
