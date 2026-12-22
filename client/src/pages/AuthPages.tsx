import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api, { getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { AuthCard } from '../components/AuthCard';
import { errorBoxClass, hintClass, linkClass, noticeBoxClass, secondaryButtonClass } from '../components/ui';
import { PATHS } from '../routes/paths';
import { GoogleButton } from '../features/auth/GoogleButton';
import { AUTH_TIMEOUT_MS, useAuthOptions } from '../features/auth/useAuthOptions';
import type { AuthResponse, Role } from '../types';

const SUBTITLE = 'Mentor–mentee tasks, submissions and progress in one place';

/** The Google button's place. It holds the button's height while the options load and says when the server is slow. */
function GoogleSignIn({ options, failed, onError }: ReturnType<typeof useAuthOptions> & { onError: (message: string) => void }) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => clearTimeout(timer);
  }, []);

  if (options && !options.googleClientId) return null;

  return (
    <div>
      {options?.googleClientId ? (
        <GoogleButton clientId={options.googleClientId} onError={onError} />
      ) : (
        <p role="status" className={`${hintClass} flex items-center justify-center text-center min-h-11`}>
          {failed
            ? 'Could not reach the server. Check your internet connection, then reload the page.'
            : slow && 'Waking up the server…'}
        </p>
      )}
    </div>
  );
}

/** One-click demo accounts. Shown only when the server runs in demo mode. */
function DemoLogin({ divided, onError }: { divided: boolean; onError: (message: string) => void }) {
  const { signIn } = useAuth();
  const [pending, setPending] = useState<Role | null>(null);
  const [slow, setSlow] = useState(false);

  const start = async (role: Role) => {
    onError('');
    setPending(role);
    setSlow(false);
    // A sleeping free-tier server can take a while to answer
    const timer = setTimeout(() => setSlow(true), 3000);
    try {
      const { data } = await api.post<AuthResponse>('/auth/demo', { role }, { timeout: AUTH_TIMEOUT_MS });
      signIn(data.token, data.user);
    } catch (err) {
      onError(getErrorMessage(err));
      setPending(null);
    } finally {
      clearTimeout(timer);
      setSlow(false);
    }
  };

  const label = (role: Role, text: string) => (pending === role && slow ? 'Waking up the server…' : text);

  return (
    <section aria-labelledby="demo-heading" className={divided ? 'mt-6 pt-6 border-t border-line' : undefined}>
      <h2 id="demo-heading" className="text-sm font-semibold">Try the demo</h2>
      <p className={`${hintClass} mt-1 mb-3`}>No sign-up needed. The demo accounts are shared and reset every 24 hours.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button type="button" disabled={pending !== null} onClick={() => start('mentor')} className={secondaryButtonClass}>
          {label('mentor', 'Try as mentor')}
        </button>
        <button type="button" disabled={pending !== null} onClick={() => start('mentee')} className={secondaryButtonClass}>
          {label('mentee', 'Try as mentee')}
        </button>
      </div>
    </section>
  );
}

export function LoginPage() {
  const { sessionExpired, accountDeleted } = useAuth();
  const [error, setError] = useState('');
  const { options, failed } = useAuthOptions();
  // The page to return to after signing in (e.g. an invite) is passed along to the pages linked here and back
  const { state } = useLocation();

  return (
    <AuthCard title="Sign in" subtitle={SUBTITLE}>
      {sessionExpired && !error && <div className={noticeBoxClass}>Your session has expired, please sign in again.</div>}
      {accountDeleted && !error && <div role="status" className={noticeBoxClass}>Your account was deleted.</div>}
      {error && <div className={errorBoxClass} role="alert">{error}</div>}

      {/* The GuestOnly guard redirects the user once they are signed in */}
      <GoogleSignIn options={options} failed={failed} onError={setError} />

      {options?.demo && <DemoLogin divided={!!options.googleClientId} onError={setError} />}

      <p className="mt-6 text-center text-sm text-muted">
        <Link to={PATHS.privacy} state={state} className={linkClass}>Privacy</Link>
        <span aria-hidden className="mx-2">·</span>
        <Link to={PATHS.guide} state={state} className={linkClass}>Guide</Link>
      </p>
    </AuthCard>
  );
}
