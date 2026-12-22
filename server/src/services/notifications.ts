import mongoose from 'mongoose';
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
