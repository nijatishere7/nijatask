import { useSyncExternalStore } from 'react';
import { canAddToHomeScreen, isInstalled } from '../../utils/platform';

/** Chrome and Edge only, so it is not in TypeScript's DOM types */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

// Module level: the event can come before React renders, and it is kept until it is used
let saved: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const save = (event: BeforeInstallPromptEvent | null) => {
  saved = event;
  listeners.forEach((listener) => listener());
};

/** Called in main.tsx before the first render */
export const catchInstallPrompt = () => {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // the app offers it in its own place
    save(e as BeforeInstallPromptEvent);
  });
  window.addEventListener('appinstalled', () => save(null));
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** How the app can be installed here: with the browser's own dialog, by hand (iPhone and iPad) or not at all */
const currentWay = (): 'dialog' | 'share-menu' | null =>
  isInstalled() ? null : saved ? 'dialog' : canAddToHomeScreen() ? 'share-menu' : null;

export function useInstallPrompt() {
  const way = useSyncExternalStore(subscribe, currentWay);
  const install = async () => {
    const event = saved;
    save(null); // the browser accepts one use of the event
    await event?.prompt().catch(() => {});
  };
  return { way, install };
}
