import { Router } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import Task, { TASK_TYPES, groupIncludes, groupMemberFilter, type TaskDoc } from '../models/Task';
import TaskProgress, { COMMENT_LIMIT, HISTORY_LIMIT, type HistoryAction, type ITaskProgress } from '../models/TaskProgress';
import Notification from '../models/Notification';
import User, { approvedMentorId, findApprovedMentees, type UserDoc } from '../models/User';
import { protect, currentUser, type AuthRequest } from '../middleware/auth';
import { HttpError, objectId, parse } from '../utils/http';
import { ensureProgressRows, menteesProgress, serializeProgress } from '../services/progress';
import { notify, quote } from '../services/notifications';
import { attachmentListSchema, releaseFiles, removedFrom, resolveAttachments, serializeAttachments } from '../services/attachments';
import type { IAttachment } from '../models/Attachment';
import { LIMITS } from '../config/limits';
import { refuseWhenFull } from '../services/capacity';

const router = Router();

router.use(protect);

// ---------- Schemas ----------

// The deadline must be sent with a time zone (e.g. 2026-12-05T10:00:00.000Z),
// otherwise the server reads it in its own time zone and the time shifts.
const deadlineSchema = z
  .string({ message: 'Enter the deadline' })
  .refine((s) => /(Z|[+-]\d{2}:\d{2})$/i.test(s) && !Number.isNaN(Date.parse(s)), {
    message: 'Deadline format is invalid',
  })
  .transform((s) => new Date(s));

const titleSchema = z
  .string({ message: 'Enter a title' })
  .trim()
  .min(1, { message: 'Title cannot be empty' })
  .max(200, { message: 'Title can be at most 200 characters' });

const noteSchema = z
  .string({ message: 'Note must be text' })
  .trim()
  .max(2000, { message: 'Note can be at most 2000 characters' });

const createSchema = z.object({
  title: titleSchema,
  shortNote: noteSchema.optional().default(''),
  type: z.enum(TASK_TYPES, { message: 'Invalid task type' }),
  deadline: deadlineSchema,
  assignedToId: objectId.optional(),
  // A group task only for these mentees (the whole group if empty or missing)
  memberIds: z.array(objectId).max(200).optional(),
  // Weekly series: total count (2-12), the first on the given deadline
  repeatWeeks: z.number().int().min(2, { message: 'A series must be at least 2 weeks' }).max(12, { message: 'A series can be at most 12 weeks' }).optional(),
  // Files already uploaded to Cloudinary (see /api/uploads/sign)
  attachments: attachmentListSchema.optional(),
  // Group task: whether mentees may share their submissions with the group (yes by default)
  allowSharing: z.boolean().optional(),
});

const updateSchema = z.object({
  title: titleSchema.optional(),
  shortNote: noteSchema.optional(),
  deadline: deadlineSchema.optional(),
  assignedToId: objectId.optional(),
  // If given, it is the full list: anyone missing is removed from the task
  attachments: attachmentListSchema.optional(),
  allowSharing: z.boolean().optional(),
});

const statusSchema = z.object({
  status: z.enum(['todo', 'in_progress', 'done'], { message: 'Invalid status' }),
});

const SUBMIT_EMPTY = 'Write a submission note or attach a file: a short explanation of what you did, a link or a file';

const submitSchema = z.object({
  submissionNote: noteSchema.optional().default(''),
  // If given, it is the full file list of the submission; if omitted, the previous files stay
  attachments: attachmentListSchema.optional(),
  // If omitted, the previous choice stays
  shareWithGroup: z.boolean().optional(),
});

const shareSchema = z.object({ share: z.boolean({ message: 'Invalid sharing choice' }) });

const commentSchema = z.object({
  text: z.string({ message: 'Write a comment' }).trim().min(1, { message: 'Write a comment' }).max(1000, { message: 'Comment can be at most 1000 characters' }),
  menteeId: objectId.optional(),
});

const seenSchema = z.object({ menteeId: objectId.optional() });

const reviewSchema = z
  .object({
    menteeId: objectId.optional(),
    decision: z.enum(['approve', 'request_changes'], { message: 'Invalid decision' }),
    feedback: noteSchema.optional().default(''),
  })
  .refine((d) => d.decision !== 'request_changes' || d.feedback.length > 0, {
    message: 'Say what needs to change when requesting changes',
  });

// ---------- Helpers ----------

const NOT_FOUND = 'Task not found';
const WEEK_MS = 7 * 24 * 3600_000;
const ARCHIVE_AFTER_MS = 14 * 24 * 3600_000;
const STATE_CHANGED = 'The task state changed in the meantime. Refresh the page and try again';

const loadTask = async (rawId: unknown): Promise<TaskDoc> => {
  const task = await Task.findById(parse(objectId, rawId));
  if (!task) throw new HttpError(404, NOT_FOUND);
  return task;
};

const sameId = (a: unknown, b: unknown): boolean => a != null && b != null && String(a) === String(b);

/** Whether the mentee is an assignee of this group/private task (it must be a task of their approved mentor) */
const isAssignedMentee = (user: UserDoc, task: TaskDoc): boolean => {
  const mentorId = approvedMentorId(user);
  if (!mentorId || !sameId(task.mentorId, mentorId)) return false;
  if (task.type === 'group') return groupIncludes(task, user._id);
  if (task.type === 'private') return sameId(task.assignedToId, user._id);
  return false;
};

const isTaskMentor = (user: UserDoc, task: TaskDoc): boolean =>
  user.role === 'mentor' && sameId(task.mentorId, user._id);

/** 404 for a task the user cannot see (its existence should not be revealed) */
const ensureVisible = (user: UserDoc, task: TaskDoc): void => {
  const visible = sameId(task.creatorId, user._id) || isTaskMentor(user, task) || isAssignedMentee(user, task);
  if (!visible) throw new HttpError(404, NOT_FOUND);
};

const SHARING_OFF = 'Sharing submissions with the group is not allowed for this task';
const GROUP_ONLY = 'Sharing is only possible on group tasks';
/** File links of a shared submission are short-lived: they stop working quickly when sharing is turned off */
const SHARED_URL_TTL_S = 15 * 60;

/** Fields for writing the sharing choice */
const shareFields = (share: boolean) => (share ? { shareWithGroup: true, sharedAt: new Date() } : { shareWithGroup: false, sharedAt: null });

const historyEntry = (action: HistoryAction, note: string, by: unknown) => ({
  $push: { history: { $each: [{ action, note, by, at: new Date() }], $slice: -HISTORY_LIMIT } },
});

/** The mentee's progress document for this task (created if missing) */
const progressFor = async (taskId: Types.ObjectId, menteeId: Types.ObjectId | string) =>
  TaskProgress.findOneAndUpdate(
    { taskId, menteeId },
    { $setOnInsert: { taskId, menteeId, status: 'todo' } },
    { returnDocument: 'after', upsert: true }
  );

/** Removes internal fields from the task object sent to the client */
const taskJson = (t: TaskDoc) => {
  const { reminderSentAt: _r, __v: _v, ...rest } = t.toObject() as unknown as Record<string, unknown>;
  return { ...rest, attachments: serializeAttachments(t.attachments) };
};

// ---------- Routes ----------

// 1. Create a new task
router.post('/', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const data = parse(createSchema, req.body);

  if (data.deadline.getTime() < Date.now() - 60_000) {
    throw new HttpError(400, 'The deadline cannot be in the past');
  }

  // Who it applies to: personal (nobody), group (the whole group or selected mentees), private (one mentee)
  if (data.allowSharing !== undefined && data.type !== 'group') throw new HttpError(400, GROUP_ONLY);

  let fields: Record<string, unknown> = { type: 'personal' };
  let recipients: unknown[] = [];
  let notice = (title: string) => title;
  let pushTitle: string | undefined;

  if (data.type !== 'personal') {
    if (user.role !== 'mentor') {
      throw new HttpError(403, 'Only mentors can create group and private tasks');
    }
    if (data.type === 'group') {
      const mentees = await findApprovedMentees(user._id);
      const memberIds = [...new Set(data.memberIds ?? [])];
      if (memberIds.some((id) => !mentees.some((m) => sameId(m._id, id)))) {
        throw new HttpError(400, 'One of the selected users is not your approved mentee');
      }
      // If the whole group is selected, the list is not stored: people who join later get the task too
      const subset = memberIds.length > 0 && memberIds.length < mentees.length ? memberIds : [];
      fields = { type: 'group', mentorId: user._id, memberIds: subset, allowSharing: data.allowSharing ?? true };
      recipients = subset.length > 0 ? subset : mentees.map((m) => m._id);
      notice = (title) => `New group task: ${title}`;
      pushTitle = 'New group task';
    } else {
      if (!data.assignedToId) {
        throw new HttpError(400, 'Select a mentee for a private task');
      }
      const mentee = await User.exists({ _id: data.assignedToId, role: 'mentee', mentorId: user._id, mentorLinkStatus: 'approved' });
      if (!mentee) {
        throw new HttpError(400, 'The selected user is not your approved mentee');
      }
      fields = { type: 'private', mentorId: user._id, assignedToId: data.assignedToId };
      recipients = [data.assignedToId];
      notice = (title) => `You were given a private task: ${title}`;
      pushTitle = 'New private task';
    }
  }

  await refuseWhenFull();
  // Archived tasks count too. A series that would pass the limit is refused as a whole.
  // shortcut: two requests at once can pass it by a few, which is harmless
  const count = data.repeatWeeks ?? 1;
  if ((await Task.countDocuments({ creatorId: user._id })) + count > LIMITS.tasksPerUser) {
    throw new HttpError(400, `You can have at most ${LIMITS.tasksPerUser} tasks. Delete some to add more.`);
  }

  // Files are verified once, all copies of a series share the same files
  const attachments = await resolveAttachments(user, data.attachments ?? []);

  // Weekly series: the same task N times, each one week later; a sequence number is added to the title
  const created: TaskDoc[] = [];
  for (let i = 0; i < count; i++) {
    const title = count > 1 ? `${data.title.slice(0, 190)} (${i + 1}/${count})` : data.title;
    const deadline = new Date(data.deadline.getTime() + i * WEEK_MS);
    created.push(await Task.create({ ...fields, title, shortNote: data.shortNote, creatorId: user._id, deadline, attachments }));
  }

  for (const task of created) await ensureProgressRows(task._id, recipients as string[]);
  // One notification is enough for a series, not one per week
  const first = created[0];
  const label = count > 1 ? `${quote(data.title)} (${count}-week series)` : quote(first.title);
  await notify(recipients as string[], 'task_assigned', notice(label), first._id, { title: pushTitle, body: label, actorId: user._id });

  // The group may have been closed while the tasks were being made. Closing removes the code before it looks
  // for tasks, so whatever it missed is found here: left alone, it would return with the mentor's next group.
  if (data.type !== 'personal' && !(await User.exists({ _id: user._id, role: 'mentor', inviteCode: { $exists: true } }))) {
    const taskIds = created.map((t) => t._id);
    await TaskProgress.deleteMany({ taskId: { $in: taskIds } });
    await Notification.deleteMany({ taskId: { $in: taskIds } });
    await Task.deleteMany({ _id: { $in: taskIds } });
    await releaseFiles(attachments);
    throw new HttpError(400, 'You do not have a group');
  }

  res.status(201).json(count > 1 ? created.map(taskJson) : taskJson(first));
});

// 2. Tasks the user can see
router.get('/', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  // Archive: finished tasks more than 14 days past their deadline stay out of the main list and are loaded separately with ?archive=1
  const wantArchive = req.query.archive === '1';
  const cutoff = Date.now() - ARCHIVE_AFTER_MS;
  const send = (items: { deadline: Date; status: string; myProgress?: { status: string }; assignees?: { status: string }[] }[]) => {
    const isArchived = (t: (typeof items)[number]) => {
      if (t.deadline.getTime() > cutoff) return false;
      if (t.myProgress) return t.myProgress.status === 'done';
      if (t.assignees) return t.assignees.length > 0 && t.assignees.every((a) => a.status === 'done');
      return t.status === 'done';
    };
    const archived = items.filter(isArchived);
    res.set('X-Archived-Count', String(archived.length));
    res.json(wantArchive ? archived : items.filter((t) => !isArchived(t)));
  };

  if (user.role === 'mentee') {
    const mentorId = approvedMentorId(user);
    const conditions: Record<string, unknown>[] = [{ type: 'personal', creatorId: user._id }];
    if (mentorId) {
      conditions.push({ type: 'group', mentorId, ...groupMemberFilter(user._id) }, { type: 'private', mentorId, assignedToId: user._id });
    }

    const tasks = await Task.find({ $or: conditions }).sort({ deadline: 1 });
    const progress = await TaskProgress.find({
      taskId: { $in: tasks.filter((t) => t.type !== 'personal').map((t) => t._id) },
      menteeId: user._id,
    }).lean();
    const byTask = new Map(progress.map((p) => [p.taskId.toString(), p]));

    send(
      tasks.map((t) =>
        t.type === 'personal'
          ? { ...taskJson(t), deadline: t.deadline, status: t.status }
          : { ...taskJson(t), deadline: t.deadline, status: t.status, myProgress: serializeProgress(byTask.get(t._id.toString()), t.deadline) }
      )
    );
    return;
  }

  // Mentor view: own personal tasks + tasks given to mentees
  const tasks = await Task.find({ $or: [{ creatorId: user._id }, { mentorId: user._id }] })
    .populate<{ assignedToId: { _id: unknown; fullName: string; email: string } | null }>('assignedToId', 'fullName email')
    .sort({ deadline: 1 });

  const mentees = await findApprovedMentees(user._id);
  const mentorTaskIds = tasks.filter((t) => t.type !== 'personal').map((t) => t._id);
  // lean: a large group has tens of thousands of rows, and they are only read
  const progress = await TaskProgress.find({ taskId: { $in: mentorTaskIds } }).lean();
  const key = (taskId: unknown, menteeId: unknown) => `${String(taskId)}_${String(menteeId)}`;
  const byKey = new Map(progress.map((p) => [key(p.taskId, p.menteeId), p]));

  const person = (m: { _id: unknown; fullName: string; email: string }) => ({
    _id: String(m._id),
    fullName: m.fullName,
    email: m.email,
  });

  send(
    tasks.map((t) => {
      const obj = { ...taskJson(t as unknown as TaskDoc), deadline: t.deadline, status: t.status };
      if (t.type === 'personal') return obj;

      // Group: current approved mentees (including those who joined later). Private: the assigned mentee.
      const people = t.type === 'group' ? mentees.filter((m) => groupIncludes(t, m._id)) : t.assignedToId ? [t.assignedToId] : [];
      return {
        ...obj,
        assignees: people.map((m) => ({
          mentee: person(m),
          ...serializeProgress(byKey.get(key(t._id, m._id)), t.deadline),
        })),
      };
    })
  );
});

// 3. Mentees' progress report (mentors only)
router.get('/mentees-progress', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  if (user.role !== 'mentor') {
    throw new HttpError(403, 'This information is for mentors only');
  }

  res.json(await menteesProgress(user._id));
});

// 4. Work status: free for a personal task; on a mentor task the mentee only picks "to do"/"in progress"
//    (to finish, they submit and the mentor approves). Withdrawing a submission also goes through here.
router.patch('/:id/status', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const { status } = parse(statusSchema, req.body);
  const task = await loadTask(req.params.id);
  ensureVisible(user, task);

  if (task.type === 'personal') {
    if (!sameId(task.creatorId, user._id)) throw new HttpError(404, NOT_FOUND);
    task.status = status;
    await task.save();
    res.json({ taskId: task._id, status: task.status });
    return;
  }

  if (!isAssignedMentee(user, task)) {
    throw new HttpError(403, 'A mentor cannot change the progress status of a task, only approve the submission or request changes');
  }
  if (status === 'done') {
    throw new HttpError(400, 'To complete the task, submit it and your mentor will approve it');
  }

  const progress = await progressFor(task._id, user._id);
  if (progress.status === 'done') {
    throw new HttpError(409, 'This task has already been approved by the mentor');
  }
  // Changes requested: the mentee resubmits the work and does not change the status by hand (the UI does not offer it either).
  // This also closes the race: a withdrawal that arrives after the mentor's decision does not overwrite it, it gets 409.
  if (progress.status === 'changes_requested') {
    throw new HttpError(409, 'Your mentor requested changes. Fix the work and submit it again');
  }

  const withdrawing = progress.status === 'submitted';
  // The status is in the filter: if the mentor decided between read and write, it is not overwritten
  const updated = await TaskProgress.findOneAndUpdate(
    { _id: progress._id, status: progress.status },
    {
      $set: { status, ...(withdrawing ? { submittedAt: null } : {}) },
      ...(withdrawing ? historyEntry('withdrawn', '', user._id) : {}),
    },
    { returnDocument: 'after' }
  );
  if (!updated) throw new HttpError(409, STATE_CHANGED);
  res.json({ taskId: task._id, status: updated.status });
});

// 5. Edit a task (creator only)
router.patch('/:id', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const data = parse(updateSchema, req.body);
  const task = await loadTask(req.params.id);
  ensureVisible(user, task);

  if (!sameId(task.creatorId, user._id)) {
    throw new HttpError(403, 'You are not allowed to edit this task');
  }

  const deadlineChanged = data.deadline !== undefined && data.deadline.getTime() !== task.deadline.getTime();
  if (deadlineChanged && data.deadline!.getTime() < Date.now() - 60_000) {
    throw new HttpError(400, 'The deadline cannot be in the past');
  }

  // Giving a private task to another mentee: only while it is not yet submitted (so the review history is not lost)
  const previousAssignee = task.assignedToId;
  const assigneeChanged = data.assignedToId !== undefined && !sameId(data.assignedToId, task.assignedToId);
  if (assigneeChanged) {
    if (task.type !== 'private') {
      throw new HttpError(400, 'The mentee can only be changed on a private task');
    }
    const mentee = await User.exists({ _id: data.assignedToId, role: 'mentee', mentorId: user._id, mentorLinkStatus: 'approved' });
    if (!mentee) {
      throw new HttpError(400, 'The selected user is not your approved mentee');
    }
    const started = await TaskProgress.exists({ taskId: task._id, status: { $in: ['submitted', 'changes_requested', 'done'] } });
    if (started) {
      throw new HttpError(409, 'The mentee has already submitted. Create a new task to change the mentee');
    }
    task.assignedToId = new Types.ObjectId(data.assignedToId);
  }

  if (data.allowSharing !== undefined) {
    if (task.type !== 'group') throw new HttpError(400, GROUP_ONLY);
    task.allowSharing = data.allowSharing;
  }

  const removedFiles: IAttachment[] = [];
  if (data.attachments !== undefined) {
    const next = await resolveAttachments(user, data.attachments, task.attachments);
    removedFiles.push(...removedFrom(task.attachments, next));
    task.attachments = next;
  }

  if (data.title !== undefined) task.title = data.title;
  if (data.shortNote !== undefined) task.shortNote = data.shortNote;
  if (data.deadline !== undefined) task.deadline = data.deadline;
  if (deadlineChanged) task.reminderSentAt = null;
  await task.save();

  if (assigneeChanged) {
    // Files in the previous mentee's (unsubmitted) progress go too
    const oldRows = await TaskProgress.find({ taskId: task._id }).select('attachments');
    removedFiles.push(...oldRows.flatMap((r) => r.attachments));
    await TaskProgress.deleteMany({ taskId: task._id });
    await Notification.deleteMany({ taskId: task._id, userId: previousAssignee });
    await ensureProgressRows(task._id, [task.assignedToId!]);
    await notify([task.assignedToId!], 'task_assigned', `You were given a private task: ${quote(task.title)}`, task._id, {
      title: 'New private task',
      body: quote(task.title),
      actorId: user._id,
    });
  }

  if (deadlineChanged && task.type !== 'personal' && !assigneeChanged) {
    // So the reminder can be sent again for the new deadline and mentees are informed
    await TaskProgress.updateMany({ taskId: task._id }, { $set: { reminderSentAt: null } });
    // Those who left the group keep their row, but must not hear of it any more
    const mentees = await findApprovedMentees(user._id);
    const rows = await TaskProgress.find({ taskId: task._id, menteeId: { $in: mentees.map((m) => m._id) }, status: { $ne: 'done' } }).select('menteeId');
    await notify(
      rows.map((r) => r.menteeId),
      'deadline_changed',
      `The deadline of ${quote(task.title)} was changed`,
      task._id,
      { body: quote(task.title), actorId: user._id }
    );
  }

  await releaseFiles(removedFiles);
  res.json(taskJson(task));
});

// 6. Mentee submits work
router.post('/:id/submit', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const { submissionNote, attachments: refs, shareWithGroup } = parse(submitSchema, req.body);
  const task = await loadTask(req.params.id);
  ensureVisible(user, task);

  if (!isAssignedMentee(user, task)) {
    throw new HttpError(403, 'You cannot submit this task');
  }
  if (shareWithGroup && task.type !== 'group') throw new HttpError(400, GROUP_ONLY);
  if (shareWithGroup && !task.allowSharing) throw new HttpError(400, SHARING_OFF);
  await refuseWhenFull();

  const progress = await progressFor(task._id, user._id);
  if (progress.status === 'done') {
    throw new HttpError(409, 'This task has already been approved by the mentor');
  }

  const attachments = refs ? await resolveAttachments(user, refs, progress.attachments) : progress.attachments;
  if (!submissionNote && attachments.length === 0) throw new HttpError(400, SUBMIT_EMPTY);

  const now = new Date();
  const updated = await TaskProgress.findOneAndUpdate(
    { _id: progress._id, status: progress.status },
    {
      $set: { status: 'submitted', submissionNote, submittedAt: now, attachments, ...(shareWithGroup === undefined ? {} : shareFields(shareWithGroup)) },
      ...historyEntry('submitted', submissionNote, user._id),
    },
    { returnDocument: 'after' }
  );
  if (!updated) throw new HttpError(409, STATE_CHANGED);
  await releaseFiles(removedFrom(progress.attachments, attachments));

  const late = now.getTime() > task.deadline.getTime();
  await notify(
    [task.mentorId!],
    'task_submitted',
    `${user.fullName} submitted ${quote(task.title)}${late ? ' (late)' : ''}`,
    task._id,
    { body: `${user.fullName}: ${quote(task.title)}${late ? ' (late)' : ''}`, actorId: user._id }
  );

  res.json({ taskId: task._id, progress: serializeProgress(updated, task.deadline) });
});

// 7. Mentor approves the submission or requests changes
router.post('/:id/review', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const { menteeId: rawMenteeId, decision, feedback } = parse(reviewSchema, req.body);
  const task = await loadTask(req.params.id);

  if (!isTaskMentor(user, task)) throw new HttpError(404, NOT_FOUND);
  if (task.type === 'personal') throw new HttpError(400, 'Personal tasks are not reviewed');

  const menteeId = rawMenteeId ?? (task.type === 'private' ? task.assignedToId?.toString() : undefined);
  if (!menteeId) throw new HttpError(400, 'Select a mentee');
  if (task.type === 'private' && !sameId(task.assignedToId, menteeId)) {
    throw new HttpError(400, 'This task does not apply to that mentee');
  }

  const mentee = await User.findOne({ _id: menteeId, role: 'mentee', mentorId: user._id, mentorLinkStatus: 'approved' });
  if (!mentee) throw new HttpError(400, 'The selected user is not your mentee');
  if (task.type === 'group' && !groupIncludes(task, mentee._id)) throw new HttpError(400, 'This task does not apply to that mentee');

  const progress = await progressFor(task._id, mentee._id);
  if (progress.status === 'done') {
    throw new HttpError(409, 'This submission has already been approved');
  }
  if (progress.status !== 'submitted') {
    throw new HttpError(409, 'Only a submitted task can be reviewed');
  }

  const status = decision === 'approve' ? 'done' : 'changes_requested';
  // If the mentee withdrew the submission in the meantime, the filter does not match
  const updated = await TaskProgress.findOneAndUpdate(
    { _id: progress._id, status: 'submitted' },
    {
      $set: { status, mentorFeedback: feedback, reviewedAt: new Date() },
      ...historyEntry(decision === 'approve' ? 'approved' : 'changes_requested', feedback, user._id),
    },
    { returnDocument: 'after' }
  );
  if (!updated) throw new HttpError(409, STATE_CHANGED);

  await notify(
    [mentee._id],
    decision === 'approve' ? 'task_approved' : 'changes_requested',
    decision === 'approve'
      ? `Your mentor approved ${quote(task.title)}`
      : `Your mentor requested changes on ${quote(task.title)}`,
    task._id,
    { body: quote(task.title), actorId: user._id }
  );

  res.json({ taskId: task._id, menteeId: mentee._id.toString(), progress: serializeProgress(updated, task.deadline) });
});

/** The parties of a comment thread: whose progress it is, who the other side is, which side is the author */
const commentParties = async (user: ReturnType<typeof currentUser>, task: Awaited<ReturnType<typeof loadTask>>, rawMenteeId?: string) => {
  if (task.type === 'personal') throw new HttpError(400, 'Comments are not available on personal tasks');
  let menteeId: Types.ObjectId | string | null | undefined;
  let recipient: Types.ObjectId | null;
  if (isTaskMentor(user, task)) {
    menteeId = rawMenteeId ?? (task.type === 'private' ? task.assignedToId : undefined);
    if (!menteeId) throw new HttpError(400, 'Select a mentee');
    const mentee = await User.findOne({ _id: menteeId, role: 'mentee', mentorId: user._id, mentorLinkStatus: 'approved' });
    const assigned = task.type === 'group' ? !!mentee && groupIncludes(task, mentee._id) : sameId(task.assignedToId, menteeId);
    if (!mentee || !assigned) throw new HttpError(400, 'This task does not apply to that mentee');
    recipient = mentee._id;
  } else if (isAssignedMentee(user, task)) {
    menteeId = user._id;
    recipient = task.mentorId;
  } else {
    throw new HttpError(403, 'You cannot comment on this task');
  }
  const seenField = isTaskMentor(user, task) ? 'mentorSeenAt' : 'menteeSeenAt';
  return { menteeId, recipient, seenField };
};

// 7b. Comment: a mentee writes on their own progress, a mentor on the selected mentee's; the other side gets a notification
router.post('/:id/comments', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const { text, menteeId: rawMenteeId } = parse(commentSchema, req.body);
  const task = await loadTask(req.params.id);
  ensureVisible(user, task);
  const { menteeId, recipient, seenField } = await commentParties(user, task, rawMenteeId);
  await refuseWhenFull();

  await progressFor(task._id, menteeId);
  const at = new Date();
  // The author has seen their own thread: their new-comment count is reset
  const updated = await TaskProgress.findOneAndUpdate(
    { taskId: task._id, menteeId },
    { $push: { comments: { $each: [{ by: user._id, text, at }], $slice: -COMMENT_LIMIT } }, $set: { [seenField]: at } },
    { returnDocument: 'after' }
  );

  const snippet = text.length > 80 ? `${text.slice(0, 77)}...` : text;
  await notify(
    [recipient!],
    'comment',
    `${user.fullName} commented on ${quote(task.title)}: ${snippet}`,
    task._id,
    { body: `${user.fullName} · ${quote(task.title)}: ${snippet}`, actorId: user._id }
  );
  res.status(201).json(serializeProgress(updated, task.deadline));
});

// 7c. Comments read: the view time is stored to reset the new-comment count
router.post('/:id/comments/seen', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const { menteeId: rawMenteeId } = parse(seenSchema, req.body ?? {});
  const task = await loadTask(req.params.id);
  ensureVisible(user, task);
  const { menteeId, seenField } = await commentParties(user, task, rawMenteeId);

  await progressFor(task._id, menteeId);
  const updated = await TaskProgress.findOneAndUpdate({ taskId: task._id, menteeId }, { $set: { [seenField]: new Date() } }, { returnDocument: 'after' });
  res.json(serializeProgress(updated, task.deadline));
});

// 7d. A mentee shares their submission with the group or stops sharing (any time after submitting)
router.patch('/:id/share', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const { share } = parse(shareSchema, req.body);
  const task = await loadTask(req.params.id);
  ensureVisible(user, task);

  if (!isAssignedMentee(user, task)) throw new HttpError(403, 'You can only share your own submission');
  if (task.type !== 'group') throw new HttpError(400, GROUP_ONLY);
  // Stopping is always allowed; turning it on only if the mentor permits and the work is submitted
  if (share && !task.allowSharing) throw new HttpError(400, SHARING_OFF);

  const filter = share
    ? { taskId: task._id, menteeId: user._id, status: { $in: ['submitted' as const, 'changes_requested' as const, 'done' as const] } }
    : { taskId: task._id, menteeId: user._id };
  const updated = await TaskProgress.findOneAndUpdate(filter, { $set: shareFields(share) }, { returnDocument: 'after' });
  if (!updated) throw new HttpError(409, 'Submit your work first, then you can share it');
  res.json({ taskId: task._id, progress: serializeProgress(updated, task.deadline) });
});

/**
 * Work shared by group mates. Only these list fields are sent:
 * mentor feedback, comments, history, email and the late flag never go to another mentee.
 */
const serializeSharedSubmission = (p: ITaskProgress, author: { _id: unknown; fullName: string }) => ({
  author: { id: String(author._id), fullName: author.fullName },
  submissionNote: p.submissionNote,
  submittedAt: p.submittedAt,
  attachments: serializeAttachments(p.attachments, SHARED_URL_TTL_S),
});

// 7f. Shared examples: submissions that are shared and approved by the mentor
router.get('/:id/shared', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const task = await loadTask(req.params.id);
  ensureVisible(user, task);

  const isMentor = isTaskMentor(user, task);
  if (!isMentor && !isAssignedMentee(user, task)) throw new HttpError(404, NOT_FOUND);
  if (task.type !== 'group' || !task.allowSharing) {
    res.json([]);
    return;
  }

  // Regardless of their own submission, every member of the group sees shared and approved work
  const rows = await TaskProgress.find({ taskId: task._id, shareWithGroup: true, status: 'done', menteeId: { $ne: user._id } }).sort({ submittedAt: 1 });

  // The author must still be an approved, active mentee of this mentor and a participant of the task
  const authors = await User.find({
    _id: { $in: rows.map((r) => r.menteeId) },
    role: 'mentee',
    mentorId: task.mentorId,
    mentorLinkStatus: 'approved',
    deactivatedAt: null,
  }).select('fullName');
  const byId = new Map(authors.filter((a) => groupIncludes(task, a._id)).map((a) => [String(a._id), a]));

  res.json(rows.flatMap((r) => {
    const author = byId.get(String(r.menteeId));
    return author ? [serializeSharedSubmission(r, author)] : [];
  }));
});

// 8. Delete a task (creator only)
router.delete('/:id', async (req: AuthRequest, res) => {
  const user = currentUser(req);
  const task = await loadTask(req.params.id);
  ensureVisible(user, task);

  if (!sameId(task.creatorId, user._id)) {
    throw new HttpError(403, 'You can only delete tasks you created');
  }

  const rows = await TaskProgress.find({ taskId: task._id }).select('attachments');
  const files = [...task.attachments, ...rows.flatMap((r) => r.attachments)];
  await TaskProgress.deleteMany({ taskId: task._id });
  await Notification.deleteMany({ taskId: task._id });
  await task.deleteOne();
  await releaseFiles(files);
  res.json({ message: 'Task deleted', id: task._id });
});

export default router;
