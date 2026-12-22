import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User, { type Role } from '../models/User';
import Task, { type ITask } from '../models/Task';
import TaskProgress, { type IHistoryEntry } from '../models/TaskProgress';
import Notification, { type NotificationType } from '../models/Notification';
import PushSubscription from '../models/PushSubscription';
import { generateUniqueInviteCode } from '../utils/codes';
import { ensureProgressRows } from './progress';
import { quote } from './notifications';
import { releaseFiles } from './attachments';

/** The shared demo accounts a visitor can enter with one click */
export const DEMO_EMAILS = {
  mentor: 'demo.mentor@example.com',
  mentee: 'demo.mentee@example.com',
} as const satisfies Record<Role, string>;

const HOUR = 3600_000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

type Id = mongoose.Types.ObjectId;

/**
 * Adds the demo data (no demo accounts may exist yet): one mentor, three approved mentees and one pending request,
 * with tasks in every state. Dates are relative to now, so the data always looks current.
 * Every document is shaped exactly like the ones the app itself creates.
 */
export const seedDemo = async (): Promise<void> => {
  const now = Date.now();
  const ago = (ms: number) => new Date(now - ms);
  const ahead = (ms: number) => new Date(now + ms);

  // Nobody can sign in with a password: the hash is of random bytes that are never stored or shown
  const randomHash = async () => bcrypt.hash(randomBytes(32).toString('hex'), 12);
  const mkUser = async (fullName: string, email: string, role: Role, extra: Record<string, unknown> = {}) =>
    User.create({ fullName, email, role, passwordHash: await randomHash(), mustChangePassword: false, isDemo: true, ...extra });

  const mentor = await mkUser('Alex Morgan', DEMO_EMAILS.mentor, 'mentor', { inviteCode: await generateUniqueInviteCode() });
  const link = { mentorId: mentor._id, mentorLinkStatus: 'approved' };
  const sam = await mkUser('Sam Lee', DEMO_EMAILS.mentee, 'mentee', link);
  const priya = await mkUser('Priya Shah', 'demo.priya@example.com', 'mentee', link);
  const jonas = await mkUser('Jonas Weber', 'demo.jonas@example.com', 'mentee', link);
  const maria = await mkUser('Maria Costa', 'demo.maria@example.com', 'mentee', { mentorId: mentor._id, mentorLinkStatus: 'pending' });
  const group = [sam._id, priya._id, jonas._id];

  // new + save (not create): the createdAt of a back-dated task is kept as given
  const mkTask = async (data: Partial<ITask> & { createdAt: Date }) => {
    const task = new Task(data);
    await task.save();
    return task;
  };
  const groupTask = (title: string, shortNote: string, createdAt: Date, deadline: Date, allowSharing = true) =>
    mkTask({ type: 'group', title, shortNote, creatorId: mentor._id, mentorId: mentor._id, deadline, allowSharing, createdAt });
  const entry = (action: IHistoryEntry['action'], note: string, by: Id, at: Date): IHistoryEntry => ({ action, note, by, at });

  // ---- Group task, finished by everyone ----
  const onboarding = await groupTask(
    'Read the onboarding guide',
    'Skim the guide, then tell us in one line what you want to get out of the next weeks.',
    ago(10 * DAY),
    ago(7 * DAY)
  );
  await ensureProgressRows(onboarding._id, group);
  for (const [i, mentee] of group.entries()) {
    const submittedAt = ago(9 * DAY - i * HOUR);
    const reviewedAt = ago(8 * DAY);
    const isPriya = mentee.equals(priya._id);
    const note = isPriya
      ? 'Read it. My goal: learn to break big tasks into small steps and plan my week every Monday.'
      : 'Read it. I want to get better at planning my work.';
    await TaskProgress.updateOne(
      { taskId: onboarding._id, menteeId: mentee },
      {
        $set: {
          status: 'done',
          submissionNote: note,
          submittedAt,
          mentorFeedback: 'Welcome aboard!',
          reviewedAt,
          // Priya's approved answer is shared, so the "Shared examples" list is not empty for Sam
          ...(isPriya ? { shareWithGroup: true, sharedAt: reviewedAt } : {}),
          history: [entry('submitted', note, mentee, submittedAt), entry('approved', 'Welcome aboard!', mentor._id, reviewedAt)],
        },
      }
    );
  }

  // ---- Group task in progress: one submitted and shared, one needs changes, one working ----
  const portfolio = await groupTask(
    'Build a personal portfolio page',
    'One page with an intro, three projects and a way to contact you. Submit a link to the live page.',
    ago(5 * DAY),
    ahead(2 * DAY)
  );
  await ensureProgressRows(portfolio._id, group);

  const samSubmittedAt = ago(1 * DAY);
  const samNote = 'Draft is live: https://example.com/sam-portfolio';
  const samSharedAt = ago(20 * HOUR);
  const mentorComment = 'Nice start! Could you add a short About section?';
  await TaskProgress.updateOne(
    { taskId: portfolio._id, menteeId: sam._id },
    {
      $set: {
        status: 'submitted',
        submissionNote: samNote,
        submittedAt: samSubmittedAt,
        shareWithGroup: true,
        sharedAt: samSharedAt,
        history: [entry('submitted', samNote, sam._id, samSubmittedAt)],
        comments: [
          { by: mentor._id, text: mentorComment, at: ago(18 * HOUR) },
          { by: sam._id, text: 'Added it, thanks for the tip.', at: ago(3 * HOUR) },
        ],
      },
    }
  );

  const priyaSubmittedAt = ago(2 * DAY);
  const priyaReviewedAt = ago(1 * DAY);
  const priyaNote = 'First version: https://example.com/priya-portfolio';
  const priyaFeedback = 'The layout is clean, but the contact form is missing. Please add one and submit again.';
  await TaskProgress.updateOne(
    { taskId: portfolio._id, menteeId: priya._id },
    {
      $set: {
        status: 'changes_requested',
        submissionNote: priyaNote,
        submittedAt: priyaSubmittedAt,
        mentorFeedback: priyaFeedback,
        reviewedAt: priyaReviewedAt,
        history: [
          entry('submitted', priyaNote, priya._id, priyaSubmittedAt),
          entry('changes_requested', priyaFeedback, mentor._id, priyaReviewedAt),
        ],
      },
    }
  );
  await TaskProgress.updateOne({ taskId: portfolio._id, menteeId: jonas._id }, { $set: { status: 'in_progress' } });

  // ---- Weekly series: the same task three times, one week apart ----
  const firstDeadline = ahead(4 * DAY);
  const reflections: Id[] = [];
  for (let i = 0; i < 3; i++) {
    const task = await groupTask(
      `Weekly reflection (${i + 1}/3)`,
      'Three lines: what went well, what was hard, what you will try next week.',
      ago(1 * DAY),
      new Date(firstDeadline.getTime() + i * WEEK)
    );
    reflections.push(task._id);
    await ensureProgressRows(task._id, group);
  }

  // ---- Private tasks ----
  const privateTask = (title: string, shortNote: string, assignee: Id, deadline: Date, createdAt: Date) =>
    mkTask({ type: 'private', title, shortNote, creatorId: mentor._id, mentorId: mentor._id, assignedToId: assignee, deadline, createdAt });

  const interview = await privateTask(
    'Mock interview prep',
    'Prepare answers to five common questions and practise them out loud.',
    sam._id,
    ago(1 * DAY),
    ago(6 * DAY)
  );
  await ensureProgressRows(interview._id, [sam._id]);

  const a11y = await privateTask(
    'Fix accessibility issues',
    'Work through the audit report: contrast, alt text and keyboard focus.',
    priya._id,
    ahead(3 * DAY),
    ago(4 * DAY)
  );
  await ensureProgressRows(a11y._id, [priya._id]);
  const a11ySubmittedAt = ago(4 * HOUR);
  const a11yNote = 'Fixed contrast and alt text. Report: https://example.com/a11y-report';
  await TaskProgress.updateOne(
    { taskId: a11y._id, menteeId: priya._id },
    { $set: { status: 'submitted', submissionNote: a11yNote, submittedAt: a11ySubmittedAt, history: [entry('submitted', a11yNote, priya._id, a11ySubmittedAt)] } }
  );

  // ---- Personal tasks ----
  await mkTask({ type: 'personal', title: 'Finish SQL course', shortNote: 'Two modules left.', creatorId: sam._id, deadline: ahead(9 * DAY), status: 'in_progress', createdAt: ago(3 * DAY) });
  await mkTask({ type: 'personal', title: 'Plan next sprint', shortNote: '', creatorId: mentor._id, deadline: ahead(3 * DAY), status: 'todo', createdAt: ago(1 * DAY) });

  // ---- Unread notifications, worded like the ones the app sends ----
  const note = (userId: Id, type: NotificationType, text: string, taskId: Id | null, createdAt: Date) => ({ userId, type, text, taskId, readAt: null, createdAt });
  await Notification.insertMany([
    note(mentor._id, 'task_submitted', `${sam.fullName} submitted ${quote(portfolio.title)}`, portfolio._id, samSubmittedAt),
    note(mentor._id, 'comment', `${sam.fullName} commented on ${quote(portfolio.title)}: Added it, thanks for the tip.`, portfolio._id, ago(3 * HOUR)),
    note(mentor._id, 'join_request', `${maria.fullName} wants to join your group`, null, ago(2 * HOUR)),
    note(sam._id, 'task_assigned', `New group task: ${quote('Weekly reflection')} (3-week series)`, reflections[0], ago(1 * DAY)),
    note(sam._id, 'comment', `${mentor.fullName} commented on ${quote(portfolio.title)}: ${mentorComment}`, portfolio._id, ago(18 * HOUR)),
  ]);
};

/**
 * Deletes the demo accounts and what they own (visitor changes included). The database is shared with real
 * accounts, so nothing else is touched: a task is picked by its owner only, never by who it is assigned to.
 * The demo users go last: after an interruption the next run still finds everything that belongs to them.
 */
const removeDemoData = async (): Promise<void> => {
  const userIds = await User.find({ isDemo: true }).distinct('_id');
  const tasks = await Task.find({ $or: [{ creatorId: { $in: userIds } }, { mentorId: { $in: userIds } }] }).select('attachments');
  const taskIds = tasks.map((t) => t._id);
  const progressFilter = { $or: [{ taskId: { $in: taskIds } }, { menteeId: { $in: userIds } }] };
  const rows = await TaskProgress.find(progressFilter).select('attachments');
  const files = [...tasks.flatMap((t) => t.attachments), ...rows.flatMap((r) => r.attachments)];

  await TaskProgress.deleteMany(progressFilter);
  await Notification.deleteMany({ $or: [{ userId: { $in: userIds } }, { taskId: { $in: taskIds } }] });
  await PushSubscription.deleteMany({ userId: { $in: userIds } });
  await Task.deleteMany({ _id: { $in: taskIds } });
  // A real account linked to the demo mentor stays and becomes solo
  await User.updateMany({ mentorId: { $in: userIds }, isDemo: { $ne: true } }, { $set: { mentorId: null, mentorLinkStatus: 'none' } });
  await User.deleteMany({ _id: { $in: userIds } });
  // After the database: a storage error must not stop the reset
  await releaseFiles(files);
};

let running: Promise<void> | null = null;

/** Replaces the demo data with a fresh seed. Calls made while a reset is running share it. */
export const resetDemo = (): Promise<void> => {
  running ??= removeDemoData()
    .then(seedDemo)
    .finally(() => {
      running = null;
    });
  return running;
};
