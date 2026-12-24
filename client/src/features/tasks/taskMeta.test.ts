import { describe, expect, test } from 'vitest';
import type { Assignee, Comment, TaskItem, TaskStatus, User } from '../../types';
import {
  bucketOf,
  canShare,
  countUnread,
  effectiveStatus,
  isDueSoon,
  isSolo,
  isTaskOverdue,
  oldestSubmission,
  showsReview,
  statusLabel,
  typeFiltersFor,
} from './taskMeta';

const H = 3_600_000;
// Fixed "now" in local time: Thursday, 10 December 2026, 12:00
const NOW = new Date(2026, 11, 10, 12, 0).getTime();
const at = (ms: number) => new Date(ms).toISOString();

const user = (role: User['role']): User => ({
  id: role === 'mentor' ? 'u-mentor' : 'u-mentee',
  fullName: 'Test User',
  email: 't@example.com',
  role,
  mentorId: null,
  mentorLinkStatus: role === 'mentee' ? 'approved' : null,
  mentorName: null,
  inviteCode: null,
  isDemo: false,
});
const mentor = user('mentor');
const mentee = user('mentee');

const progress = (status: TaskStatus, submittedAt: string | null = null) => ({
  status,
  submissionNote: '',
  submittedAt,
  mentorFeedback: '',
  reviewedAt: null,
  isLate: false,
  history: [],
  comments: [],
});

const assignee = (id: string, status: TaskStatus, submittedAt: string | null = null): Assignee => ({
  ...progress(status, submittedAt),
  mentee: { _id: id, fullName: id, email: `${id}@example.com` },
});

const task = (over: Partial<TaskItem> = {}): TaskItem => ({
  _id: 't1',
  title: 'Sample task',
  type: 'group',
  creatorId: mentor.id,
  deadline: at(NOW + 3 * 24 * H),
  status: 'todo',
  ...over,
});

describe('effectiveStatus', () => {
  test('a personal task shows its own status', () => {
    expect(effectiveStatus(task({ type: 'personal', status: 'in_progress' }), mentee)).toBe('in_progress');
  });

  test('a mentee sees the status of their own work, "todo" if there is none', () => {
    expect(effectiveStatus(task({ myProgress: progress('submitted') }), mentee)).toBe('submitted');
    expect(effectiveStatus(task(), mentee)).toBe('todo');
  });

  test('mentor: done if everyone is approved, submitted if anyone is in review, in_progress if anyone is working', () => {
    expect(effectiveStatus(task({ assignees: [assignee('a', 'done'), assignee('b', 'done')] }), mentor)).toBe('done');
    expect(effectiveStatus(task({ assignees: [assignee('a', 'done'), assignee('b', 'submitted')] }), mentor)).toBe('submitted');
    expect(effectiveStatus(task({ assignees: [assignee('a', 'todo'), assignee('b', 'changes_requested')] }), mentor)).toBe('in_progress');
    expect(effectiveStatus(task({ assignees: [assignee('a', 'todo')] }), mentor)).toBe('todo');
  });

  test('a group task with no mentees is not "done" for the mentor', () => {
    expect(effectiveStatus(task({ assignees: [] }), mentor)).toBe('todo');
  });
});

describe('lateness and 48 hours', () => {
  test('open work past its deadline is late; submitted or approved work is not', () => {
    const past = at(NOW - H);
    expect(isTaskOverdue(task({ deadline: past, myProgress: progress('in_progress') }), mentee, NOW)).toBe(true);
    expect(isTaskOverdue(task({ deadline: past, myProgress: progress('submitted') }), mentee, NOW)).toBe(false);
    expect(isTaskOverdue(task({ deadline: past, myProgress: progress('done') }), mentee, NOW)).toBe(false);
  });

  test('for a mentor the task is late if even one mentee is still open', () => {
    const t = task({ deadline: at(NOW - H), assignees: [assignee('a', 'done'), assignee('b', 'todo')] });
    expect(isTaskOverdue(t, mentor, NOW)).toBe(true);
    expect(isTaskOverdue({ ...t, assignees: [assignee('a', 'done'), assignee('b', 'submitted')] }, mentor, NOW)).toBe(false);
  });

  test('the 48-hour boundary is included; past deadlines and anything beyond 48 hours are not', () => {
    const t = (ms: number) => task({ deadline: at(NOW + ms), myProgress: progress('todo') });
    expect(isDueSoon(t(48 * H), mentee, NOW)).toBe(true);
    expect(isDueSoon(t(48 * H + 1), mentee, NOW)).toBe(false);
    expect(isDueSoon(t(-1), mentee, NOW)).toBe(false);
    expect(isDueSoon(task({ deadline: at(NOW + H), myProgress: progress('submitted') }), mentee, NOW)).toBe(false);
  });
});

describe('bucketOf', () => {
  const mine = (deadline: number, status: TaskStatus = 'todo') => task({ deadline: at(deadline), myProgress: progress(status) });

  test('today lasts until local midnight', () => {
    expect(bucketOf(mine(new Date(2026, 11, 10, 23, 59).getTime()), mentee, NOW)).toBe('today');
    expect(bucketOf(mine(new Date(2026, 11, 11, 0, 1).getTime()), mentee, NOW)).toBe('week');
  });

  test('beyond 7 days is "later", open work in the past is "overdue"', () => {
    expect(bucketOf(mine(NOW + 8 * 24 * H), mentee, NOW)).toBe('later');
    expect(bucketOf(mine(NOW - H), mentee, NOW)).toBe('overdue');
  });

  test('status beats the deadline: approved is "done", submitted is "review"', () => {
    expect(bucketOf(mine(NOW - H, 'done'), mentee, NOW)).toBe('done');
    expect(bucketOf(mine(NOW - H, 'submitted'), mentee, NOW)).toBe('review');
  });
});

describe('oldestSubmission', () => {
  test('time of the oldest submission awaiting review; Infinity if none', () => {
    const t = task({
      assignees: [assignee('a', 'submitted', at(NOW - 2 * H)), assignee('b', 'submitted', at(NOW - 5 * H)), assignee('c', 'done', at(NOW - 9 * H))],
    });
    expect(oldestSubmission(t)).toBe(NOW - 5 * H);
    expect(oldestSubmission(task({ assignees: [assignee('a', 'todo')] }))).toBe(Infinity);
  });
});

describe('countUnread', () => {
  const c = (fromMentee: boolean, ms: number): Comment => ({ fromMentee, text: 'x', at: at(ms) });
  const comments = [c(false, NOW - 3 * H), c(true, NOW - 2 * H), c(false, NOW - H)];

  test('only comments from the other side are counted', () => {
    expect(countUnread(comments, 'mentee', null)).toBe(2);
    expect(countUnread(comments, 'mentor', null)).toBe(1);
  });

  test('comments before the last view count as read; the later of the server and local view times is used', () => {
    expect(countUnread(comments, 'mentee', at(NOW - 2 * H))).toBe(1);
    expect(countUnread(comments, 'mentee', at(NOW - 2 * H), at(NOW - H))).toBe(0);
    expect(countUnread(comments, 'mentee', at(NOW), at(NOW - 4 * H))).toBe(0);
  });
});

describe('canShare', () => {
  test('only a mentee, only on a group task, and only if the mentor has not disabled it', () => {
    expect(canShare(task(), mentee)).toBe(true);
    expect(canShare(task({ allowSharing: false }), mentee)).toBe(false);
    expect(canShare(task({ type: 'private' }), mentee)).toBe(false);
    expect(canShare(task({ type: 'personal' }), mentee)).toBe(false);
    expect(canShare(task(), mentor)).toBe(false);
  });
});

describe('statusLabel', () => {
  test('done means "Approved" on mentor-assigned tasks and "Done" on personal tasks', () => {
    expect(statusLabel('done', 'group')).toBe('Approved');
    expect(statusLabel('done', 'private')).toBe('Approved');
    expect(statusLabel('done', 'personal')).toBe('Done');
  });

  test('other statuses use the glossary labels', () => {
    expect(statusLabel('todo', 'group')).toBe('To do');
    expect(statusLabel('in_progress', 'group')).toBe('In progress');
    expect(statusLabel('submitted', 'group')).toBe('In review');
    expect(statusLabel('changes_requested', 'group')).toBe('Changes requested');
  });
});

describe('a user on their own', () => {
  const solo: User = { ...mentee, mentorLinkStatus: 'none' };
  const pending: User = { ...mentee, mentorLinkStatus: 'pending' };
  const own = task({ type: 'personal' });
  const values = (u: User, tasks: TaskItem[], selected: Parameters<typeof typeFiltersFor>[2] = 'all') =>
    typeFiltersFor(u, tasks, selected).map((f) => f.value);

  test('is someone who neither runs a group nor has been let into one', () => {
    expect([solo, pending, mentee, mentor].map(isSolo)).toEqual([true, true, false, false]);
  });

  test('has nothing to filter by type, and no work in review', () => {
    for (const u of [solo, pending]) {
      expect(values(u, [])).toEqual([]);
      expect(values(u, [own])).toEqual([]);
      expect(showsReview(u, [own])).toBe(false);
    }
  });

  test('keeps the filters of tasks left from a group', () => {
    expect(values(solo, [own, task()])).toEqual(['all', 'group', 'personal']);
    expect(values(solo, [task({ type: 'private' })])).toEqual(['all', 'private', 'personal']);
    expect(showsReview(solo, [own, task()])).toBe(true);
  });

  test('keeps a filter that is already on, so that it can be turned off', () => {
    expect(values(solo, [own], 'group')).toEqual(['all', 'group', 'personal']);
    expect(values(solo, [own], 'personal')).toEqual(['all', 'personal']);
  });

  test('others always see all of them', () => {
    for (const u of [mentee, mentor]) {
      expect(values(u, [])).toEqual(['all', 'group', 'private', 'personal']);
      expect(showsReview(u, [])).toBe(true);
    }
  });
});
