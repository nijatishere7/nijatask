import { useState } from 'react';

const PREFIX = 'nijatask_dismissed_';

/** A hint the user can close for good on this device. If the browser's storage is blocked, it is closed until the page is opened again. */
export function useDismissed(hint: string): [dismissed: boolean, dismiss: () => void] {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(PREFIX + hint) !== null;
    } catch {
      return false;
    }
  });
  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(PREFIX + hint, '1');
    } catch {
      /* not remembered */
    }
  };
  return [dismissed, dismiss];
}
