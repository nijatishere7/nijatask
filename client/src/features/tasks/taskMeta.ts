import type { Comment, HistoryAction, TaskItem, TaskStatus, TaskType, User } from '../../types';

export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  submitted: 'In review',
  changes_requested: 'Changes requested',
  done: 'Done',
};

// Green = approved/done, amber = needs attention (in review, changes requested), neutral = the rest. Red is only for late/delete
export const STATUS_CLASS: Record<TaskStatus, string> = {
  todo: 'bg-surface-2 border-line-strong text-muted',
  in_progress: 'bg-surface border-primary-ink/40 text-primary-ink',
  submitted: 'bg-accent-soft border-accent/50 text-accent-ink',
  changes_requested: 'bg-surface border-accent/70 text-accent-ink',
  done: 'bg-success-soft border-success/40 text-success-ink',
};

/** On a mentor-assigned task, "done" means the mentor approved it */
export const statusLabel = (status: TaskStatus, type: TaskType): string =>
  status === 'done' && type !== 'personal' ? 'Approved' : STATUS_LABEL[status];

export const HISTORY_LABEL: Record<HistoryAction, string> = {
  submitted: 'Submitted',
  withdrawn: 'Withdrawn',
  approved: 'Approved',
  changes_requested: 'Changes requested',
};

/** Statuses still being worked on (can become late) */
export const OPEN_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'changes_requested'];

/** On a mentor-assigned task, a mentee can only switch between these statuses */
export const MENTEE_SELECTABLE: TaskStatus[] = ['todo', 'in_progress'];

export const TYPE_FILTERS: { value: 'all' | TaskType; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'group', label: 'Group' },
  { value: 'private', label: 'Private' },
  { value: 'personal', label: 'Personal' },
];

/** On their own: neither runs a group nor has been let into one (a request may be waiting) */
export const isSolo = (user: User): boolean => user.role === 'mentee' && user.mentorLinkStatus !== 'approved';

/** The type filters worth showing. A solo user sees a group type only if tasks of it are left from a group, or the filter is on. */
export const typeFiltersFor = (user: User, tasks: TaskItem[], selected: 'all' | TaskType) => {
  if (!isSolo(user)) return TYPE_FILTERS;
  const filters = TYPE_FILTERS.filter(
    ({ value }) => value === 'all' || value === 'personal' || value === selected || tasks.some((t) => t.type === value)
  );
  // "All" and "Personal" alone would be the same list
  return filters.length > 2 || selected !== 'all' ? filters : [];
};

/** Personal tasks are never reviewed */
export const showsReview = (user: User, tasks: TaskItem[]): boolean => !isSolo(user) || tasks.some((t) => t.type !== 'personal');

/**
 * Overall status of a card:
 * - personal task: its own status;
 * - mentee: the status of their own work;
 * - mentor: "done" if everyone is approved, "submitted" if anyone awaits review, otherwise in progress.
 */
export const effectiveStatus = (task: TaskItem, user: User): TaskStatus => {
  if (task.type === 'personal') return task.status;
  if (user.role === 'mentee') return task.myProgress?.status ?? 'todo';
  const list = task.assignees ?? [];
  if (list.length > 0 && list.every((a) => a.status === 'done')) return 'done';
  if (list.some((a) => a.status === 'submitted')) return 'submitted';
  if (list.some((a) => a.status !== 'todo')) return 'in_progress';
  return 'todo';
};

/** Only the creator can edit or delete a task */
export const canManage = (task: TaskItem, user: User): boolean => task.creatorId === user.id;

/** Card action: request -> (success message) -> refresh the list; on error shows a message and rethrows */
export type RunAction = (request: () => Promise<unknown>, okMessage: string | null, failMessage: string) => Promise<void>;

/** Status is freely selectable on a personal task */
export const PERSONAL_SELECTABLE: TaskStatus[] = ['todo', 'in_progress', 'done'];

/** Late: work is still open (not submitted) and the deadline has passed */
const isStillOpen = (task: TaskItem, user: User): boolean =>
  user.role === 'mentor' && task.type !== 'personal'
    ? (task.assignees ?? []).some((a) => OPEN_STATUSES.includes(a.status))
    : OPEN_STATUSES.includes(effectiveStatus(task, user));

export const isTaskOverdue = (task: TaskItem, user: User, now: number): boolean =>
  isStillOpen(task, user) && new Date(task.deadline).getTime() < now;

export const URGENT_HOURS = 48;

/** Less than 48 hours to the deadline and the work is still open */
export const isDueSoon = (task: TaskItem, user: User, now: number): boolean => {
  const ms = new Date(task.deadline).getTime() - now;
  return isStillOpen(task, user) && ms >= 0 && ms <= URGENT_HOURS * 3_600_000;
};

export type Bucket = 'review' | 'overdue' | 'today' | 'week' | 'later' | 'done';
/** Single-section view opened from the status buttons (?section=review) */
export type FocusSection = Extract<Bucket, 'review' | 'overdue'> | 'soon';

export const SECTION_LABEL: Record<FocusSection, string> = {
  overdue: 'Late',
  soon: `Due within ${URGENT_HOURS} hours`,
  review: 'Awaiting review',
};

export const BUCKET_LABEL: Record<Bucket, string> = {
  review: 'Awaiting review',
  overdue: 'Late',
  today: 'Today',
  week: 'This week',
  later: 'Later',
  done: 'Done',
};

/** Mentors see review first; for a mentee, work in review is no longer their turn */
export const BUCKET_ORDER: Record<User['role'], Bucket[]> = {
  mentor: ['review', 'overdue', 'today', 'week', 'later', 'done'],
  mentee: ['overdue', 'today', 'week', 'later', 'review', 'done'],
};

const WEEK_MS = 7 * 24 * 3_600_000;

export const bucketOf = (task: TaskItem, user: User, now: number): Bucket => {
  const status = effectiveStatus(task, user);
  if (status === 'done') return 'done';
  if (status === 'submitted') return 'review';
  if (isTaskOverdue(task, user, now)) return 'overdue';
  const due = new Date(task.deadline);
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  if (due <= endOfToday) return 'today';
  return due.getTime() - now <= WEEK_MS ? 'week' : 'later';
};

/** Mentor review queue: the longest-waiting submission first */
export const oldestSubmission = (task: TaskItem): number =>
  Math.min(
    ...(task.assignees ?? []).filter((a) => a.status === 'submitted' && a.submittedAt).map((a) => new Date(a.submittedAt!).getTime()),
    Infinity
  );

/** Number of comments from the other side written after the last view (server-side or just opened on this page) */
export const countUnread = (comments: Comment[], viewer: User['role'], seenAt?: string | null, seenLocal?: string | null): number => {
  const seenMs = Math.max(seenAt ? Date.parse(seenAt) : 0, seenLocal ? Date.parse(seenLocal) : 0);
  return comments.filter((c) => c.fromMentee !== (viewer === 'mentee') && Date.parse(c.at) > seenMs).length;
};

/** Whether a mentee can share their submission with the group (group tasks only, unless the mentor disabled it) */
export const canShare = (task: TaskItem, user: User): boolean =>
  user.role === 'mentee' && task.type === 'group' && task.allowSharing !== false;
