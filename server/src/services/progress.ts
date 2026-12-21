import mongoose from 'mongoose';
import Task, { OPEN_STATUSES, groupIncludes, type TaskStatus } from '../models/Task';
import { findApprovedMentees } from '../models/User';
import TaskProgress, { type ITaskProgress } from '../models/TaskProgress';
import { serializeAttachments } from './attachments';

type Id = mongoose.Types.ObjectId | string;
const oid = (id: Id) => new mongoose.Types.ObjectId(String(id));

/** Creates progress documents for the mentees a task is shown to (existing ones are left alone) */
export const ensureProgressRows = async (taskId: Id, menteeIds: Id[]): Promise<void> => {
  if (menteeIds.length === 0) return;
  await TaskProgress.bulkWrite(
    menteeIds.map((id) => ({
      updateOne: {
        filter: { taskId: oid(taskId), menteeId: oid(id) },
        update: { $setOnInsert: { taskId: oid(taskId), menteeId: oid(id), status: 'todo' as TaskStatus } },
        upsert: true,
      },
    }))
  );
};

/** Creates progress documents for a newly approved mentee on the mentor's existing group tasks */
export const ensureProgressForNewMentee = async (mentorId: Id, menteeId: Id): Promise<void> => {
  // Only tasks given to the whole group; tasks given to selected mentees do not apply to a newcomer
  const groupTasks = await Task.find({ type: 'group', mentorId, 'memberIds.0': { $exists: false } }).select('_id');
  if (groupTasks.length === 0) return;
  await TaskProgress.bulkWrite(
    groupTasks.map((t) => ({
      updateOne: {
        filter: { taskId: t._id, menteeId: oid(menteeId) },
        update: { $setOnInsert: { taskId: t._id, menteeId: oid(menteeId), status: 'todo' as TaskStatus } },
        upsert: true,
      },
    }))
  );
};

/** Prepares progress data for the client */
export const serializeProgress = (p: Partial<ITaskProgress> | null | undefined, deadline: Date) => {
  const submittedAt = p?.submittedAt ?? null;
  return {
    status: (p?.status ?? 'todo') as TaskStatus,
    submissionNote: p?.submissionNote ?? '',
    submittedAt,
    mentorFeedback: p?.mentorFeedback ?? '',
    reviewedAt: p?.reviewedAt ?? null,
    isLate: !!submittedAt && submittedAt.getTime() > deadline.getTime(),
    history: (p?.history ?? []).map((h) => ({
      action: h.action,
      note: h.note,
      by: h.by.toString(),
      at: h.at,
    })),
    attachments: serializeAttachments(p?.attachments),
    shareWithGroup: p?.shareWithGroup ?? false,
    mentorSeenAt: p?.mentorSeenAt ?? null,
    menteeSeenAt: p?.menteeSeenAt ?? null,
    comments: (p?.comments ?? []).map((c) => ({
      fromMentee: String(c.by) === String(p?.menteeId),
      text: c.text,
      at: c.at,
    })),
  };
};

/** Progress across the mentor's approved mentees (for the mentor page and the coordinator report) */
export const menteesProgress = async (mentorId: Id) => {
  const mentees = await findApprovedMentees(mentorId);
  const tasks = await Task.find({ mentorId, type: { $in: ['group', 'private'] } })  .select('type assignedToId memberIds deadline');
  const progress = await TaskProgress.find({
    taskId: { $in: tasks.map((t) => t._id) },
    menteeId: { $in: mentees.map((m) => m._id) },
  }).select('taskId menteeId status submittedAt');
  const rowOf = new Map(progress.map((p) => [`${p.taskId}_${p.menteeId}`, p]));
  const now = Date.now();

  return mentees.map((m) => {
    const mine = tasks.filter((t) => (t.type === 'group' ? groupIncludes(t, m._id) : String(t.assignedToId) === String(m._id)));
    const rows = mine.map((t) => ({ t, p: rowOf.get(`${t._id}_${m._id}`) }));
    const status = (p: (typeof rows)[number]['p']): TaskStatus => p?.status ?? 'todo';

    const totalTasks = mine.length;
    const doneTasks = rows.filter((x) => status(x.p) === 'done').length;
    return {
      menteeId: m._id.toString(),
      fullName: m.fullName,
      email: m.email,
      doneTasks,
      totalTasks,
      awaitingReview: rows.filter((x) => status(x.p) === 'submitted').length,
      overdueTasks: rows.filter((x) => OPEN_STATUSES.includes(status(x.p)) && x.t.deadline.getTime() < now).length,
      lateSubmissions: rows.filter((x) => x.p?.submittedAt && x.p.submittedAt.getTime() > x.t.deadline.getTime()).length,
      completionRate: totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0,
    };
  });
};
