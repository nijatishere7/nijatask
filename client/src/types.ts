export type Role = 'mentor' | 'mentee';
export type TaskType = 'group' | 'private' | 'personal';
export type TaskStatus = 'todo' | 'in_progress' | 'submitted' | 'changes_requested' | 'done';
export type MentorLinkStatus = 'none' | 'pending' | 'approved';

export interface User {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  mentorId: string | null;
  /** Mentee only */
  mentorLinkStatus: MentorLinkStatus | null;
  mentorName: string | null;
  /** Mentor only: the code mentees use to join */
  inviteCode: string | null;
  /** Shared demo account: group code and similar actions are disabled */
  isDemo: boolean;
}

/** What the sign-in page can offer (GET /auth/options) */
export interface AuthOptions {
  demo: boolean;
  /** null when Google sign-in is off */
  googleClientId: string | null;
  signupOpen: boolean;
}

/** What an invite link shows (GET /group/invite/:code) */
export interface GroupInvite {
  mentorName: string;
  /** The user is already an approved mentee of this group */
  joined: boolean;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export type HistoryAction = 'submitted' | 'withdrawn' | 'approved' | 'changes_requested';

export interface HistoryEntry {
  action: HistoryAction;
  note: string;
  by: string;
  at: string;
}

/** One mentee's progress on a mentor task */
export interface Progress {
  status: TaskStatus;
  submissionNote: string;
  submittedAt: string | null;
  mentorFeedback: string;
  reviewedAt: string | null;
  isLate: boolean;
  history: HistoryEntry[];
  comments: Comment[];
  /** When the comments were last seen (for the new-comment count) */
  mentorSeenAt?: string | null;
  menteeSeenAt?: string | null;
  /** Files attached to the submission */
  attachments?: Attachment[];
  /** The mentee has shared the work with group mates as an example */
  shareWithGroup?: boolean;
}

export type FileKind = 'image' | 'video' | 'raw';

/** File stored in Cloudinary; url/downloadUrl are time-limited signed links */
export interface Attachment {
  publicId: string;
  kind: FileKind;
  name: string;
  size: number;
  format: string;
  url: string;
  downloadUrl: string;
}

/** Reference sent to the server when a file is attached to a task/submission */
export interface AttachmentRef {
  publicId: string;
  kind: FileKind;
  name: string;
}

export interface UploadConfig {
  enabled: boolean;
  maxFiles: number;
  limits: Record<FileKind, number>;
  /** Space all files of one user can take up together */
  bytesPerUser: number;
  /** extension -> kind */
  extensions: Record<string, FileKind>;
}

/** The user's file space (GET /uploads/space); "former" files are on tasks of a mentor they are no longer with */
export interface FileSpace {
  usedBytes: number;
  limitBytes: number;
  formerFiles: number;
  formerBytes: number;
}

export interface Comment {
  fromMentee: boolean;
  text: string;
  at: string;
}

export interface Person {
  _id: string;
  fullName: string;
  email: string;
}

export interface Assignee extends Progress {
  mentee: Person;
}

export interface TaskItem {
  _id: string;
  title: string;
  shortNote?: string;
  type: TaskType;
  creatorId: string;
  mentorId?: string | null;
  assignedToId?: string | Person | null;
  /** Group task: if empty it goes to the whole group, otherwise only to these mentees */
  memberIds?: string[];
  /** Mentor materials */
  attachments?: Attachment[];
  /** Group task: whether mentees may share their submissions with the group */
  allowSharing?: boolean;
  deadline: string;
  /** Only meaningful for personal tasks */
  status: TaskStatus;
  /** Mentee view: their own progress (absent on a personal task) */
  myProgress?: Progress;
  /** Mentor view: each mentee's progress (absent on a personal task) */
  assignees?: Assignee[];
}

/** Work shared by a group mate and approved by the mentor (only these fields are returned) */
export interface SharedSubmission {
  author: { id: string; fullName: string };
  submissionNote: string;
  submittedAt: string | null;
  attachments: Attachment[];
}

export interface MenteeProgress {
  menteeId: string;
  fullName: string;
  email: string;
  doneTasks: number;
  totalTasks: number;
  awaitingReview: number;
  overdueTasks: number;
  /** Work submitted after the deadline */
  lateSubmissions: number;
  completionRate: number;
}

export interface MenteeSummary {
  id: string;
  fullName: string;
  email: string;
  since: string;
}

export interface MentorMentees {
  pending: MenteeSummary[];
  approved: MenteeSummary[];
}

export type NotificationType =
  | 'task_assigned'
  | 'deadline_changed'
  | 'deadline_soon'
  | 'task_submitted'
  | 'task_approved'
  | 'changes_requested'
  | 'join_request'
  | 'join_approved'
  | 'mentee_left'
  | 'join_rejected'
  | 'removed_from_group'
  | 'comment'
  | 'group_closed';

export interface AppNotification {
  id: string;
  type: NotificationType;
  text: string;
  taskId: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationList {
  unreadCount: number;
  items: AppNotification[];
}
