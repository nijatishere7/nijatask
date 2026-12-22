import mongoose from 'mongoose';
import webpush from 'web-push';
import { env } from '../config/env';
import PushSubscription from '../models/PushSubscription';
import type { NotificationType } from '../models/Notification';

type Id = mongoose.Types.ObjectId | string;
export interface PushMessage {
  title: string;
  body: string;
  url: string;
}
type Target = { endpoint: string; keys: { p256dh: string; auth: string } };

const cfg = env.vapid;
if (cfg) webpush.setVapidDetails(cfg.subject, cfg.publicKey, cfg.privateKey);

/** Browsers' push services. The server only sends requests to these (SSRF protection). */
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];
export const isPushEndpoint = (endpoint: string): boolean => {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
};

/** In tests, send is replaced with a fake version */
export const pusher = {
  enabled: cfg !== null,
  publicKey: cfg?.publicKey ?? null,
  async send(target: Target, msg: PushMessage): Promise<void> {
    await webpush.sendNotification(target, JSON.stringify(msg), { TTL: 24 * 3600 });
  },
};

/**
 * Push title: says what happened. The app name is not in the title, because iOS adds "from NijaTask" itself,
 * and other systems show the app name/icon separately anyway.
 */
export const PUSH_TITLES: Record<NotificationType, string> = {
  task_assigned: 'New task',
  deadline_changed: 'Deadline changed',
  deadline_soon: 'Deadline approaching',
  task_submitted: 'New submission',
  task_approved: 'Task approved',
  changes_requested: 'Changes requested',
  join_request: 'New join request',
  join_approved: 'You joined the group',
  mentee_left: 'Mentee left the group',
  join_rejected: 'Request declined',
  removed_from_group: 'You were removed from the group',
  comment: 'New comment',
  password_reset: 'Password reset code',
  group_closed: 'Group closed',
};

/** The page a notification opens (same rule as NotificationBell on the client) */
export const pushUrl = (type: NotificationType, taskId: Id | null): string => {
  if (type === 'join_request' || type === 'mentee_left') return '/group';
  return taskId ? `/?task=${String(taskId)}` : '/';
};

/** Sends to all of a user's devices; removes dead subscriptions (404/410). An error does not break the main operation. */
export const pushToUsers = async (userIds: Id[], msg: PushMessage): Promise<void> => {
  if (!pusher.enabled || userIds.length === 0) return;
  const subs = await PushSubscription.find({ userId: { $in: userIds } });
  await Promise.all(
    subs.map(async (s) => {
      try {
        await pusher.send({ endpoint: s.endpoint, keys: s.keys }, msg);
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await s.deleteOne();
        else console.error('[push] could not send:', code ?? err);
      }
    })
  );
};
