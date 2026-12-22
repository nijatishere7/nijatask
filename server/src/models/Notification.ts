import mongoose, { Schema } from 'mongoose';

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
  | 'password_reset'
  | 'group_closed';

export const NOTIFICATION_TYPES: NotificationType[] = [
  'task_assigned',
  'deadline_changed',
  'deadline_soon',
  'task_submitted',
  'task_approved',
  'changes_requested',
  'join_request',
  'join_approved',
  'mentee_left',
  'join_rejected',
  'removed_from_group',
  'comment',
  'password_reset',
  'group_closed',
];

export interface INotification {
  userId: mongoose.Types.ObjectId;
  type: NotificationType;
  text: string;
  taskId: mongoose.Types.ObjectId | null;
  readAt: Date | null;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    text: { type: String, required: true, maxlength: 500 },
    taskId: { type: Schema.Types.ObjectId, ref: 'Task', default: null },
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

NotificationSchema.index({ userId: 1, createdAt: -1 });
// Old notifications are deleted automatically after 60 days
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 24 * 3600 });

export default mongoose.model<INotification>('Notification', NotificationSchema);
