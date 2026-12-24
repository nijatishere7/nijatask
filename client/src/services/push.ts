import api from './api';
import { isInstalled, isIos } from '../utils/platform';

/** The browser knows push notifications. They also need the service worker, see serviceWorkerReady. */
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** iPhone/iPad: push only works in an app installed with "Add to Home Screen" (iOS 16.4+) */
export const isIosBrowser = () => isIos() && !isInstalled();

export const getPushConfig = () => api.get<{ enabled: boolean; publicKey: string | null }>('/push/config').then((r) => r.data);

const WORKER_PATIENCE_MS = 10_000;

/**
 * The active service worker, or null if there is none (the development server, or registering it failed).
 * It is registered after the page has loaded, so on the very first visit it can still be on its way.
 */
export const serviceWorkerReady = (): Promise<ServiceWorkerRegistration | null> =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), WORKER_PATIENCE_MS)),
  ]);

export const currentSubscription = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;

/** VAPID key from base64url text to bytes */
const keyBytes = (base64url: string) => {
  const b64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

/** Asks for permission (must be called from a user button press), subscribes the device and sends it to the server */
export const enablePush = async (publicKey: string): Promise<'granted' | 'denied' | 'default'> => {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission;
  const reg = await serviceWorkerReady();
  if (!reg) throw new Error('Service worker not found');
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
  await api.post('/push/subscriptions', sub.toJSON());
  return 'granted';
};

export const disablePush = async (): Promise<void> => {
  const sub = await currentSubscription();
  if (!sub) return;
  await api.delete('/push/subscriptions', { data: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
};

/** On sign-out: this device should no longer receive any account's notifications. The server removes the dead subscription on the next send. */
export const dropPushOnSignOut = () => {
  if (!pushSupported()) return;
  currentSubscription()
    .then((sub) => sub?.unsubscribe())
    .catch(() => {});
};
