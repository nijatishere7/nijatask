import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import axios from 'axios';
import api, { getErrorMessage } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { hintClass } from '../../components/ui';
import { isInAppBrowser } from '../../utils/inAppBrowser';
import type { AuthResponse } from '../../types';
import { AUTH_TIMEOUT_MS } from './useAuthOptions';

/** Only the parts of Google Identity Services that are used here */
interface GoogleId {
  initialize: (config: { client_id: string; callback: (response: { credential: string }) => void; ux_mode: 'popup' }) => void;
  renderButton: (
    parent: HTMLElement,
    options: { theme: 'outline' | 'filled_black'; size: 'large'; text: 'continue_with'; width: number }
  ) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

const SCRIPT_URL = 'https://accounts.google.com/gsi/client?hl=en'; // the app is in English

// Module level, so the script is loaded and initialized once (also under StrictMode and after revisiting the page)
let script: Promise<GoogleId> | null = null;
let initialized = false;
let onCredential: (credential: string) => void = () => {};

const loadGoogle = () =>
  (script ??= new Promise<GoogleId>((resolve, reject) => {
    const el = document.createElement('script');
    const fail = () => {
      script = null; // the next visit to the page tries again
      el.remove();
      reject(new Error('Google sign-in script did not load'));
    };
    el.src = SCRIPT_URL;
    el.async = true;
    el.onload = () => (window.google ? resolve(window.google.accounts.id) : fail());
    el.onerror = fail;
    document.head.append(el);
  }));

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');
const watchTheme = (onChange: () => void) => {
  const query = darkQuery();
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

/** Google's own button (a custom one is not allowed). A successful sign-in is redirected by the GuestOnly guard. */
export function GoogleButton({ clientId, onError }: { clientId: string; onError: (message: string) => void }) {
  const { signIn } = useAuth();
  const box = useRef<HTMLDivElement>(null);
  const dark = useSyncExternalStore(watchTheme, () => darkQuery().matches);
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    onCredential = async (credential) => {
      onError('');
      setPending(true);
      try {
        const { data } = await api.post<AuthResponse>('/auth/google', { credential }, { timeout: AUTH_TIMEOUT_MS });
        signIn(data.token, data.user);
      } catch (err) {
        const closed = axios.isAxiosError(err) && (err.response?.data as { code?: string } | undefined)?.code === 'SIGNUP_CLOSED';
        onError(closed ? 'Sign-ups aren\'t open yet. You can try the demo.' : getErrorMessage(err));
        setPending(false);
      }
    };
  }, [signIn, onError]);

  useEffect(() => {
    let alive = true;
    loadGoogle().then(
      (google) => {
        const parent = box.current;
        if (!alive || !parent) return;
        if (!initialized) {
          google.initialize({ client_id: clientId, callback: (r) => onCredential(r.credential), ux_mode: 'popup' });
          initialized = true;
        }
        parent.replaceChildren(); // drawn again when the theme changes
        google.renderButton(parent, {
          theme: dark ? 'filled_black' : 'outline',
          size: 'large',
          text: 'continue_with',
          width: Math.min(parent.clientWidth, 400), // 400 is Google's maximum
        });
      },
      () => {
        if (alive) setFailed(true);
      }
    );
    return () => {
      alive = false;
    };
  }, [clientId, dark]);

  return (
    <>
      {/* The height of the button is reserved; the light colour scheme stops a white box behind Google's frame in dark mode */}
      {!failed && <div ref={box} className="flex justify-center min-h-11 [color-scheme:light]" />}
      <p role="status" className={`${hintClass} text-center`}>
        {failed && 'Google sign-in couldn\'t load. Check your connection or content blocker, then reload the page.'}
        {pending && 'Signing in…'}
      </p>
      {isInAppBrowser(navigator.userAgent) && (
        <p className={`${hintClass} text-center mt-2`}>If the Google button doesn't appear, open this page in your browser.</p>
      )}
    </>
  );
}
