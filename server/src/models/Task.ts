import mongoose, { Schema, HydratedDocument } from 'mongoose';
import { AttachmentSchema, type IAttachment } from './Attachment';

/**
 * group    – to all (approved) mentees of the mentor
 * private  – to a single mentee of the mentor
 * personal – for the user themselves
 *
 * For mentor tasks (group, private) each mentee's progress is stored in a separate TaskProgress document.
 * Task.status is only used for personal tasks.
 */
export type TaskType = 'group' | 'private' | 'personal';

/**
 * todo → in_progress → submitted (mentee submitted) → done (mentor approved)
 *                                  ↘ changes_requested (mentor requested changes) → submitted again
 * Personal tasks only use todo / in_progress / done.
 */
export type TaskStatus = 'todo' | 'in_progress' | 'submitted' | 'changes_requested' | 'done';

export const TASK_TYPES = ['group', 'private', 'personal'] as const;
export const TASK_STATUSES = ['todo', 'in_progress', 'submitted', 'changes_requested', 'done'] as const;
/** Statuses that are not yet submitted (open) */
export const OPEN_STATUSES: TaskStatus[] = ['todo', 'in_progress', 'changes_requested'];

export interface ITask {
  title: string;
  shortNote: string;
  type: TaskType;
  creatorId: mongoose.Types.ObjectId;
  mentorId: mongoose.Types.ObjectId | null;
  assignedToId: mongoose.Types.ObjectId | null;
  // Group task: if empty, applies to the whole group; otherwise only to the selected mentees
  memberIds: mongoose.Types.ObjectId[];
  deadline: Date;
  // Personal tasks only
  status: TaskStatus;
  reminderSentAt: Date | null;
  // Materials added by the mentor (or, for a personal task, the owner)
  attachments: IAttachment[];
  // Group task: whether mentees may share their submissions with the group
  allowSharing: boolean;
}

export type TaskDoc = HydratedDocument<ITask>;

const TaskSchema = new Schema<ITask>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    shortNote: { type: String, default: '', trim: true, maxlength: 2000 },
    type: { type: String, enum: TASK_TYPES, required: true },
    creatorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    mentorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    assignedToId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    memberIds: { type: [Schema.Types.ObjectId], ref: 'User', default: [] },
    deadline: { type: Date, required: true },
    status: { type: String, enum: TASK_STATUSES, default: 'todo' },
    reminderSentAt: { type: Date, default: null },
    attachments: { type: [AttachmentSchema], default: [] },
    allowSharing: { type: Boolean, default: true },
  },
  { timestamps: true }
);

TaskSchema.index({ creatorId: 1, deadline: 1 });
TaskSchema.index({ mentorId: 1, type: 1 });
TaskSchema.index({ assignedToId: 1, type: 1 });
TaskSchema.index({ deadline: 1 });
// Is the file still in use (deletion, daily cleanup): avoids scanning the whole collection
TaskSchema.index({ 'attachments.publicId': 1 });

export default mongoose.model<ITask>('Task', TaskSchema);

/** Whether the group task applies to this mentee (empty list = whole group) */
export const groupIncludes = (task: { memberIds?: mongoose.Types.ObjectId[] | null }, menteeId: unknown): boolean =>
  !task.memberIds?.length || task.memberIds.some((id) => String(id) === String(menteeId));

/** Mongo filter: group tasks that apply to the whole group or where the mentee is among the selected ones */
export const groupMemberFilter = (menteeId: unknown) => ({
  $or: [{ 'memberIds.0': { $exists: false } }, { memberIds: menteeId }],
});
