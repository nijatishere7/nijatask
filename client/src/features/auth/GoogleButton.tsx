import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

/** Only the parts of Google Identity Services that are used here */
interface GoogleId {
  initialize: (config: { client_id: string; callback: (response: { credential: string }) => void; ux_mode: 'popup' }) => void;
  renderButton: (
    parent: HTMLElement,
    options: { theme: 'outline' | 'filled_black'; size: 'large'; text: 'continue_with'; locale: 'en'; width: number }
  ) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

const SCRIPT_URL = 'https://accounts.google.com/gsi/client?hl=en'; // the app is in English
/** After this long the user is told that the script did not load; if it still arrives, the button appears */
const LOAD_PATIENCE_MS = 8000;
const REDRAW_DELAY_MS = 150;
/** Google's maximum */
const MAX_WIDTH = 400;

// Module level, so the script is loaded and initialized once (also under StrictMode and after revisiting the page)
let script: Promise<GoogleId> | null = null;
let initialized = false;
const ignore = () => {};
let receive: (credential: string) => void = ignore;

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

interface Props {
  clientId: string;
  /** While a sign-in is running */
  disabled: boolean;
  onCredential: (credential: string) => void;
  /** Shown while the script is loading */
  placeholder: ReactNode;
  /** Shown if the script does not load */
  problem: ReactNode;
}

/** Google's own button (a custom one is not allowed) */
export function GoogleButton({ clientId, disabled, onCredential, placeholder, problem }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const dark = useSyncExternalStore(watchTheme, () => darkQuery().matches);
  const [google, setGoogle] = useState<GoogleId | null>(null);
  const [late, setLate] = useState(false);

  useEffect(() => {
    // Google's window can stay open while the user chooses the demo: its answer must not start a second sign-in
    receive = disabled ? ignore : onCredential;
    return () => {
      receive = ignore;
    };
  }, [disabled, onCredential]);

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => setLate(true), LOAD_PATIENCE_MS);
    loadGoogle().then(
      (loaded) => {
        if (!alive) return;
        clearTimeout(timer);
        if (!initialized) {
          loaded.initialize({ client_id: clientId, callback: (r) => receive(r.credential), ux_mode: 'popup' });
          initialized = true;
        }
        setGoogle(loaded);
      },
      () => {
        if (alive) setLate(true);
      }
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [clientId]);

  // Drawn again when the theme or the width changes (a rotated phone): the button itself cannot stretch
  useEffect(() => {
    const parent = box.current;
    if (!google || !parent) return;
    let drawnWidth = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const draw = () => {
      const width = Math.min(parent.clientWidth, MAX_WIDTH);
      if (width === 0 || width === drawnWidth) return;
      drawnWidth = width;
      parent.replaceChildren();
      google.renderButton(parent, { theme: dark ? 'filled_black' : 'outline', size: 'large', text: 'continue_with', locale: 'en', width });
    };
    draw();
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(draw, REDRAW_DELAY_MS);
    });
    observer.observe(parent);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, [google, dark]);

  return (
    <>
      {!google && (late ? problem : placeholder)}
      {/* While Google's frame loads, Google shows its own placeholder above it: the fixed height hides the second one, so the
          page does not jump. The frame is 44px high and starts 2px higher; the padding and the open sides keep its focus ring. */}
      {/* The light colour scheme stops a white box behind Google's frame in dark mode; inert also reaches into the frame */}
      <div ref={box} inert={disabled}
        className={`flex justify-center [color-scheme:light] ${google ? 'h-[44px] pt-[2px] overflow-y-clip' : ''} ${disabled ? 'opacity-50' : ''}`} />
    </>
  );
}
