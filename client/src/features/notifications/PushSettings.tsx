import { useEffect, useState } from 'react';
import { BellRing } from 'lucide-react';
import { getErrorMessage } from '../../services/api';
import { useFeedback } from '../../context/FeedbackContext';
import { currentSubscription, disablePush, enablePush, getPushConfig, isIosBrowser, pushSupported } from '../../services/push';
import { canAddToHomeScreen } from '../../utils/platform';
import { hintClass, panelClass, primaryButtonClass, secondaryButtonClass } from '../../components/ui';

type State = 'loading' | 'hidden' | 'ios' | 'unsupported' | 'denied' | 'off' | 'on';

/** Profile: turn phone/browser notifications on or off on this device */
export function PushSettings() {
  const { success, error } = useFeedback();
  const [state, setState] = useState<State>('loading');
  const [publicKey, setPublicKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const cfg = await getPushConfig().catch(() => null);
      let next: State;
      if (!cfg?.enabled || !cfg.publicKey) next = 'hidden';
      else if (isIosBrowser() && !pushSupported()) next = 'ios';
      else if (!pushSupported() || !(await navigator.serviceWorker.getRegistration())) next = 'unsupported';
      else if (Notification.permission === 'denied') next = 'denied';
      else next = (await currentSubscription()) && Notification.permission === 'granted' ? 'on' : 'off';
      if (!alive) return;
      setPublicKey(cfg?.publicKey ?? null);
      setState(next);
    })();
    return () => {
      alive = false;
    };
  }, []);

  if (state === 'loading' || state === 'hidden') return null;

  const turnOn = async () => {
    if (!publicKey) return;
    setBusy(true);
    try {
      const result = await enablePush(publicKey);
      if (result === 'granted') {
        setState('on');
        success('Notifications are enabled on this device');
      } else if (result === 'denied') setState('denied');
    } catch (err) {
      error(getErrorMessage(err, 'Could not enable notifications'));
    } finally {
      setBusy(false);
    }
  };

  const turnOff = async () => {
    setBusy(true);
    try {
      await disablePush();
      setState('off');
    } catch (err) {
      error(getErrorMessage(err, 'Could not turn off notifications'));
    } finally {
      setBusy(false);
    }
  };

  const message: Record<Exclude<State, 'loading' | 'hidden'>, string> = {
    // The install card is shown above this one if the browser can install the app
    ios: `On iPhone and iPad, notifications work only in the installed app. ${
      canAddToHomeScreen()
        ? 'Install it first, then open it from your Home Screen and turn them on here.'
        : 'To install it, open this page in Safari.'
    }`,
    unsupported: 'This browser does not support notifications. Use Chrome, Edge, Firefox, or the app added to your home screen.',
    denied: 'Notifications are blocked in this browser. Allow them in the site settings, then reload the page.',
    off: 'Get new tasks, review results, comments and deadline reminders even when the app is closed.',
    on: 'This device receives notifications. They stop automatically when you sign out.',
  };

  return (
    <section className={`p-5 sm:p-6 ${panelClass}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <BellRing aria-hidden className="size-5 text-primary-ink" />
            Push notifications
          </h2>
          <p className={`${hintClass} mt-1`}>{message[state]}</p>
        </div>
        {state === 'off' && (
          <button type="button" onClick={turnOn} disabled={busy} className={primaryButtonClass}>
            {busy ? 'Please wait...' : 'Turn on notifications'}
          </button>
        )}
        {state === 'on' && (
          <button type="button" onClick={turnOff} disabled={busy} className={secondaryButtonClass}>
            {busy ? 'Please wait...' : 'Turn off'}
          </button>
        )}
      </div>
    </section>
  );
}
