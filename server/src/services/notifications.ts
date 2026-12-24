import mongoose from 'mongoose';
import { LIMITS } from '../config/limits';
import Notification, { type NotificationType } from '../models/Notification';
import { PUSH_TITLES, pushToUsers, pushUrl } from './push';

/** Separate title/text for push: shorter text is used when the in-app text would repeat the title */
export interface PushText {
  title?: string;
  body?: string;
}

type Id = mongoose.Types.ObjectId | string;

interface NotifyOptions extends PushText {
  /** The person whose action it is: required when the text names or quotes someone */
  actorId?: Id;
}

/** Old notifications are looked for once in this many new ones, so a user can have a few more than the limit for a while */
const TRIM_EVERY = 20;

const trimNotifications = async (userId: Id): Promise<void> => {
  const old = await Notification.find({ userId }).sort({ createdAt: -1 }).skip(LIMITS.notificationsPerUser).select('_id').lean();
  if (old.length > 0) await Notification.deleteMany({ _id: { $in: old.map((n) => n._id) } });
};

/**
 * Creates notifications for users. Sending a notification must never break the main operation,
 * so an error is only written to the log.
 */
export const notify = async (
  userIds: Id[],
  type: NotificationType,
  text: string,
  taskId: Id | null = null,
  { actorId, ...push }: NotifyOptions = {}
): Promise<void> => {
  if (userIds.length === 0) return;
  const body = text.slice(0, 500);
  try {
    await Notification.insertMany(userIds.map((userId) => ({ userId, type, text: body, taskId, actorId })));
    // By chance instead of counting: it needs no memory, and a server that restarts often still gets there
    for (const userId of userIds) if (Math.random() < 1 / TRIM_EVERY) await trimNotifications(userId);
  } catch (err) {
    console.error('[notify] could not create notification:', err);
  }
  // Not awaited: slow responses from push services must not slow down the request
  const message = {
    title: (push.title ?? PUSH_TITLES[type]).slice(0, 80),
    body: (push.body ?? text).slice(0, 500),
    url: pushUrl(type, taskId),
  };
  void pushToUsers(userIds, message).catch((err) =>
    console.error('[push] error:', err)
  );
};

/** Shortens the task title in notification texts */
export const quote = (title: string): string => `"${title.length > 80 ? `${title.slice(0, 77)}...` : title}"`;
