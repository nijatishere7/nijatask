import mongoose, { Schema, HydratedDocument } from 'mongoose';
import { TASK_STATUSES, type TaskStatus } from './Task';
import { AttachmentSchema, type IAttachment } from './Attachment';

export type HistoryAction = 'submitted' | 'withdrawn' | 'approved' | 'changes_requested';

export interface IHistoryEntry {
  action: HistoryAction;
  note: string;
  by: mongoose.Types.ObjectId;
  at: Date;
}

/** Short conversation between mentor and mentee about a task */
export interface IComment {
  by: mongoose.Types.ObjectId;
  text: string;
  at: Date;
}

/** One mentee's progress on a mentor task (group or private): status, submission, mentor decision, history */
export interface ITaskProgress {
  taskId: mongoose.Types.ObjectId;
  menteeId: mongoose.Types.ObjectId;
  status: TaskStatus;
  submissionNote: string;
  submittedAt: Date | null;
  mentorFeedback: string;
  reviewedAt: Date | null;
  reminderSentAt: Date | null;
  history: IHistoryEntry[];
  comments: IComment[];
  // When each side last saw the comments: the new-comment count is the other party's comments after that
  mentorSeenAt: Date | null;
  menteeSeenAt: Date | null;
  // Files the mentee attached to the submission
  attachments: IAttachment[];
  // The mentee has opened their work to group mates as an example (group tasks only, off by default)
  shareWithGroup: boolean;
  sharedAt: Date | null;
}

export type TaskProgressDoc = HydratedDocument<ITaskProgress>;

// A task list loads every row in full, so these keep a row full of the longest allowed texts under 150 KB
export const HISTORY_LIMIT = 8;
export const COMMENT_LIMIT = 25;

const HistorySchema = new Schema<IHistoryEntry>(
  {
    action: { type: String, enum: ['submitted', 'withdrawn', 'approved', 'changes_requested'], required: true },
    note: { type: String, default: '', maxlength: 2000 },
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    at: { type: Date, required: true },
  },
  { _id: false }
);

const CommentSchema = new Schema<IComment>(
  {
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    at: { type: Date, required: true },
  },
  { _id: false }
);

const TaskProgressSchema = new Schema<ITaskProgress>(
  {
    taskId: { type: Schema.Types.ObjectId, ref: 'Task', required: true },
    menteeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: TASK_STATUSES, default: 'todo' },
    submissionNote: { type: String, default: '', trim: true, maxlength: 2000 },
    submittedAt: { type: Date, default: null },
    mentorFeedback: { type: String, default: '', trim: true, maxlength: 2000 },
    reviewedAt: { type: Date, default: null },
    reminderSentAt: { type: Date, default: null },
    history: { type: [HistorySchema], default: [] },
    comments: { type: [CommentSchema], default: [] },
    mentorSeenAt: { type: Date, default: null },
    menteeSeenAt: { type: Date, default: null },
    attachments: { type: [AttachmentSchema], default: [] },
    shareWithGroup: { type: Boolean, default: false },
    sharedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

TaskProgressSchema.index({ taskId: 1, menteeId: 1 }, { unique: true });
TaskProgressSchema.index({ menteeId: 1 });
TaskProgressSchema.index({ taskId: 1, shareWithGroup: 1 });
// Is the file still in use (deletion, daily cleanup): avoids scanning the whole collection
TaskProgressSchema.index({ 'attachments.publicId': 1 });

export default mongoose.model<ITaskProgress>('TaskProgress', TaskProgressSchema);
