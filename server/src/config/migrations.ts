import Task, { groupIncludes } from '../models/Task';
import TaskProgress from '../models/TaskProgress';
import User from '../models/User';
import type { Types } from 'mongoose';

/**
 * Adapts data left over from older versions to the current schema. Every step is harmless if it runs again.
 */
export const runMigrations = async (): Promise<void> => {
  // 0) Email used to be unique, for every account or for password accounts only; accounts can share one now. No collection yet = nothing to drop.
  const indexes = await User.collection.indexes().catch((err: { codeName?: string }) => {
    if (err.codeName === 'NamespaceNotFound') return [];
    throw err;
  });
  for (const { name, unique } of indexes) {
    if (!unique || (name !== 'email_1' && name !== 'email_password_unique')) continue;
    await User.collection.dropIndex(name);
    console.log(`[migration] the unique email index ${name} was dropped`);
  }
  // Built before requests are served: the unique indexes are what stops two accounts being made at once
  await User.createIndexes();

  // 1) Mentees used to be linked to a mentor directly by code: existing links count as approved
  const linked = await User.updateMany(
    { role: 'mentee', mentorId: { $ne: null }, mentorLinkStatus: { $exists: false } },
    { $set: { mentorLinkStatus: 'approved' } }
  );
  if (linked.modifiedCount > 0) {
    console.log(`[migration] ${linked.modifiedCount} mentee-mentor links marked as approved`);
  }

  // 2) Progress on private tasks is moved from the Task document to TaskProgress
  const legacyPrivate = await Task.collection
    .find({ type: 'private', assignedToId: { $ne: null }, $or: [{ submissionNote: { $exists: true } }, { mentorFeedback: { $exists: true } }] })
    .toArray();
  if (legacyPrivate.length > 0) {
    await TaskProgress.bulkWrite(
      legacyPrivate.map((t) => ({
        updateOne: {
          filter: { taskId: t._id, menteeId: t.assignedToId },
          update: {
            $setOnInsert: {
              taskId: t._id,
              menteeId: t.assignedToId,
              status: t.status ?? 'todo',
              submissionNote: t.submissionNote ?? '',
              mentorFeedback: t.mentorFeedback ?? '',
            },
          },
          upsert: true,
        },
      }))
    );
    console.log(`[migration] ${legacyPrivate.length} private task progress records moved to the new format`);
  }
  await Task.collection.updateMany(
    { $or: [{ submissionNote: { $exists: true } }, { mentorFeedback: { $exists: true } }] },
    { $unset: { submissionNote: '', mentorFeedback: '' } }
  );

  // 3) Private tasks and 4) group tasks of approved mentees get a progress document if one is missing
  //    (reminders rely on them). All in a single bulkWrite, not a separate query per task/mentee.
  const [privateTasks, groupTasks, mentees] = await Promise.all([
    Task.find({ type: 'private', assignedToId: { $ne: null } }).select('assignedToId'),
    Task.find({ type: 'group' }).select('mentorId memberIds'),
    User.find({ role: 'mentee', mentorLinkStatus: 'approved', mentorId: { $ne: null } }).select('mentorId'),
  ]);

  const groupTasksOf = new Map<string, typeof groupTasks>();
  for (const t of groupTasks) {
    const key = String(t.mentorId);
    groupTasksOf.set(key, [...(groupTasksOf.get(key) ?? []), t]);
  }

  const pairs: [Types.ObjectId, Types.ObjectId][] = [
    ...privateTasks.map((t): [Types.ObjectId, Types.ObjectId] => [t._id, t.assignedToId!]),
    ...mentees.flatMap((m) =>
      (groupTasksOf.get(String(m.mentorId)) ?? [])
        .filter((t) => groupIncludes(t, m._id))
        .map((t): [Types.ObjectId, Types.ObjectId] => [t._id, m._id])
    ),
  ];
  if (pairs.length > 0) {
    await TaskProgress.bulkWrite(
      pairs.map(([taskId, menteeId]) => ({
        updateOne: {
          filter: { taskId, menteeId },
          update: { $setOnInsert: { taskId, menteeId, status: 'todo' as const } },
          upsert: true,
        },
      })),
      { ordered: false }
    );
  }
};
