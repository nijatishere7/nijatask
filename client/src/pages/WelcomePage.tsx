import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, matchPath, useLocation } from 'react-router-dom';
import axios, { type AxiosResponse } from 'axios';
import { CalendarClock, ChartNoAxesColumn, MessageSquareText, Users } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Wordmark } from '../components/Wordmark';
import { errorBoxClass, hintClass, linkClass, noticeBoxClass, panelClass, secondaryButtonClass, tapAreaClass } from '../components/ui';
import { PATHS } from '../routes/paths';
import { GoogleButton } from '../features/auth/GoogleButton';
import { AUTH_TIMEOUT_MS, useAuthOptions } from '../features/auth/useAuthOptions';
import { isInAppBrowser } from '../utils/inAppBrowser';
import type { AuthResponse, Role } from '../types';

const SLOW_MS = 3000;

/** True after a few seconds of waiting: a sleeping free-tier server needs up to a minute, and the user should know why */
function useSlow(waiting: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [waiting]);
  return slow;
}

const signUpClosed = (err: unknown) =>
  axios.isAxiosError(err) && (err.response?.data as { code?: string } | undefined)?.code === 'SIGNUP_CLOSED';

/** The first page a stranger sees. It is at /login, and in place of the invite page for someone who is signed out. */
export function WelcomePage() {
  const { signIn, sessionExpired, accountDeleted } = useAuth();
  const { options, failed } = useAuthOptions();
  const [error, setError] = useState('');
  const [pending, setPending] = useState<'google' | Role | null>(null);
  const loading = !options && !failed;
  const slow = useSlow(loading || pending !== null);
  const demo = !!options?.demo;

  // The page to return to after signing in is passed along to the pages linked here and back
  const { pathname, search, state } = useLocation();
  const from = matchPath(PATHS.join, pathname) ? pathname + search : (state as { from?: string } | null)?.from;
  const invited = !!from && !!matchPath(PATHS.join, from.split(/[?#]/)[0]);

  const start = useCallback(
    async (who: 'google' | Role, request: () => Promise<AxiosResponse<AuthResponse>>) => {
      setError('');
      setPending(who);
      try {
        const { data } = await request();
        signIn(data.token, data.user); // the route guards lead on from here
      } catch (err) {
        setError(signUpClosed(err) ? `Sign-ups aren't open yet.${demo ? ' You can try the demo.' : ''}` : getErrorMessage(err));
        setPending(null);
      }
    },
    [signIn, demo]
  );
  const signInWithGoogle = useCallback(
    (credential: string) =>
      void start('google', () => api.post<AuthResponse>('/auth/google', { credential }, { timeout: AUTH_TIMEOUT_MS })),
    [start]
  );
  const startDemo = (role: Role) => start(role, () => api.post<AuthResponse>('/auth/demo', { role }, { timeout: AUTH_TIMEOUT_MS }));

  const placeholder = <div aria-hidden className="h-11 rounded-lg bg-surface-2 animate-pulse motion-reduce:animate-none" />;
  const orDemo = demo ? ' You can still try the demo.' : '';
  const status = loading
    ? slow ? 'Waking up the server. The first load can take a minute.' : 'Loading sign-in…'
    : pending
    ? slow ? 'Waking up the server. This can take a minute.' : 'Signing in…'
    : 'Use your Google account to get started.';

  return (
    <WelcomeLayout status={status}>
      {sessionExpired && !error && <div role="status" className={noticeBoxClass}>Your session has expired, please sign in again.</div>}
      {accountDeleted && !error && <div role="status" className={noticeBoxClass}>Your account was deleted.</div>}
      {error && <div className={errorBoxClass} role="alert">{error}</div>}
      {invited && (
        <p className="mb-4 flex gap-2.5 p-3 rounded-lg bg-primary-soft text-sm">
          <Users className="w-5 h-5 shrink-0 text-primary-ink" aria-hidden />
          <span>
            <b className="font-semibold text-primary-ink">You're invited to a group.</b> Sign in to see whose it is. Nothing is sent until you confirm.
          </span>
        </p>
      )}

      {loading ? (
        placeholder
      ) : failed ? (
        <Problem text="Could not reach the server. Check your internet connection." retry />
      ) : options?.googleClientId ? (
        <GoogleButton clientId={options.googleClientId} disabled={pending !== null} onCredential={signInWithGoogle} placeholder={placeholder}
          problem={<Problem text={`Google sign-in didn't load. A slow connection or a content blocker can cause this.${orDemo}`} retry />} />
      ) : (
        <Problem text={`Sign-in isn't available right now.${orDemo || ' Please try again later.'}`} />
      )}
      {options?.googleClientId && isInAppBrowser(navigator.userAgent) && (
        <p className={`${hintClass} mt-2 text-center text-balance`}>If Google sign-in doesn't work here, open this page in your browser.</p>
      )}

      {demo && (
        <section aria-labelledby="demo-heading">
          <p className="my-4 flex items-center gap-3 text-xs font-medium text-muted before:h-px before:flex-1 before:bg-divider after:h-px after:flex-1 after:bg-divider">OR</p>
          <h3 id="demo-heading" className="text-sm font-semibold">Try the demo</h3>
          <p className={`${hintClass} mt-1 mb-3`}>No sign-up needed. The demo accounts are shared and reset every 24 hours.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled={pending !== null} onClick={() => startDemo('mentor')} className={`${secondaryButtonClass} max-[359px]:px-2`}>Try as mentor</button>
            <button type="button" disabled={pending !== null} onClick={() => startDemo('mentee')} className={`${secondaryButtonClass} max-[359px]:px-2`}>Try as mentee</button>
          </div>
        </section>
      )}

      {/* For both ways in, Google and the demo */}
      <p className="mt-5 text-center text-xs text-balance text-muted">
        By continuing you agree to the <Link to={PATHS.terms} state={{ from }} className={linkClass}>Terms</Link> and{' '}
        <Link to={PATHS.privacy} state={{ from }} className={linkClass}>Privacy notice</Link>.
      </p>
      <p className="mt-2 text-center text-xs text-muted">
        New here? Read the <Link to={PATHS.guide} state={{ from }} className={`inline-block ${tapAreaClass} ${linkClass}`}>guide</Link>.
      </p>
    </WelcomeLayout>
  );
}

const FEATURES = [
  { icon: CalendarClock, text: 'Deadlines & status tracking' },
  { icon: MessageSquareText, text: 'Direct mentor feedback & file submissions' },
  { icon: ChartNoAxesColumn, text: 'Group and personal progress at a glance' },
];

/** Laptop: what the app is on the left, the sign-in card on the right. Phone and tablet: one column, with the card before the features. */
function WelcomeLayout({ status, children }: { status: string; children: ReactNode }) {
  return (
    <main className="min-h-dvh bg-ground text-ink flex items-center justify-center px-4 py-6 lg:py-12 safe-x">
      {/* The card spans both rows: the introduction sits at the bottom of its row and the features at the top of theirs, so together they are centred beside it */}
      <div className="grid w-full max-w-md gap-y-6 lg:max-w-5xl lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-x-16 lg:gap-y-9 lg:px-6 xl:gap-x-20 xl:px-0">
        <div className="text-center lg:self-end lg:text-left">
          <Wordmark className="h-12 max-lg:mx-auto sm:h-14" />
          <h1 className="mt-3 text-xl sm:text-2xl lg:mt-8 lg:text-4xl lg:leading-tight font-bold tracking-[-0.02em]">
            Tasks, feedback and progress for mentors and mentees
          </h1>
          <p className="mt-1.5 text-sm text-muted lg:mt-4 lg:text-base">Free to use, on your own or with a group.</p>
        </div>
        <section aria-labelledby="sign-in-heading" className={`p-5 sm:p-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center ${panelClass}`}>
          <h2 id="sign-in-heading" className="text-lg font-semibold tracking-[-0.01em]">Sign in</h2>
          {/* Says what to do, and what is happening while the server answers: the line is always there, so the card does not jump */}
          <p role="status" className={`${hintClass} mt-0.5 mb-4 max-[359px]:text-xs max-[359px]:leading-5`}>{status}</p>
          {children}
        </section>
        <ul className="max-lg:mx-auto space-y-2.5 text-sm max-[359px]:text-xs text-muted lg:space-y-4 lg:self-start lg:text-base lg:text-ink">
          {FEATURES.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-2.5 lg:gap-3.5">
              <span className="shrink-0 lg:grid lg:size-9 lg:place-items-center lg:rounded-lg lg:border lg:border-divider lg:bg-surface">
                <Icon className="size-4 text-primary-ink lg:size-4.5" aria-hidden />
              </span>
              {text}
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}

/** Why signing in is not possible right now. The installed app has no reload button of its own. */
function Problem({ text, retry }: { text: string; retry?: boolean }) {
  return (
    <div role="alert" className="text-sm text-center text-balance">
      <p>{text}</p>
      {retry && (
        <button type="button" onClick={() => window.location.reload()} className={`mt-3 ${secondaryButtonClass}`}>Try again</button>
      )}
    </div>
  );
}
