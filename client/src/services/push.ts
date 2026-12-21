import api from './api';

/** The browser supports push and the service worker is registered (only in a production build) */
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** iPhone/iPad: push only works in an app installed with "Add to Home Screen" (iOS 16.4+) */
export const isIosBrowser = () => {
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone;
};

export const getPushConfig = () => api.get<{ enabled: boolean; publicKey: string | null }>('/push/config').then((r) => r.data);

const registration = () => navigator.serviceWorker.getRegistration();

export const currentSubscription = async () => (await registration())?.pushManager.getSubscription() ?? null;

/** VAPID key from base64url text to bytes */
const keyBytes = (base64url: string) => {
  const b64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};

/** Asks for permission (must be called from a user button press), subscribes the device and sends it to the server */
export const enablePush = async (publicKey: string): Promise<'granted' | 'denied' | 'default'> => {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission;
  const reg = await registration();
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
