import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import api, { getErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { AuthCard } from '../components/AuthCard';
import { errorBoxClass, hintClass, inputClass, labelClass, linkClass, noticeBoxClass, primaryButtonClass, secondaryButtonClass } from '../components/ui';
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
    <div className="mb-6 pb-6 border-b border-line">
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
function DemoLogin({ onError }: { onError: (message: string) => void }) {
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
    <section aria-labelledby="demo-heading" className="mt-6 pt-6 border-t border-line">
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
  const { signIn, sessionExpired } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { options, failed } = useAuthOptions();
  // The page to return to after signing in (e.g. an invite) is passed along to the pages linked here and back
  const { state } = useLocation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post<AuthResponse>('/auth/login', { email, password });
      signIn(data.token, data.user); // The GuestOnly guard redirects the user automatically
    } catch (err) {
      setError(getErrorMessage(err));
      setLoading(false);
    }
  };

  return (
    <AuthCard title="Sign in" subtitle={SUBTITLE}>
      {sessionExpired && !error && <div className={noticeBoxClass}>Your session has expired, please sign in again.</div>}
      {error && <div className={errorBoxClass} role="alert">{error}</div>}

      <GoogleSignIn options={options} failed={failed} onError={setError} />

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className={labelClass}>Email</label>
          <input id="email" type="email" required autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={inputClass} />
        </div>
        <div>
          <label htmlFor="password" className={labelClass}>Password</label>
          <input id="password" type="password" required autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} className={inputClass} />
        </div>
        <button type="submit" disabled={loading} className={`w-full ${primaryButtonClass}`}>
          {loading ? 'Please wait...' : 'Sign in'}
        </button>
      </form>

      {options?.demo && <DemoLogin onError={setError} />}

      <p className="mt-6 text-center text-sm text-muted">
        Don't have an account? <Link to={PATHS.register} state={state} className={linkClass}>Register</Link>
      </p>
      <p className="mt-2 text-center text-sm text-muted">
        <Link to={PATHS.resetPassword} state={state} className={linkClass}>Forgot your password?</Link>
        <span aria-hidden className="mx-2">·</span>
        <Link to={PATHS.privacy} state={state} className={linkClass}>Privacy</Link>
        <span aria-hidden className="mx-2">·</span>
        <Link to={PATHS.guide} state={state} className={linkClass}>Guide</Link>
      </p>
    </AuthCard>
  );
}

/** Setting a new password with a one-time code from the mentor (no email is sent) */
export function ResetPasswordPage() {
  const { signIn } = useAuth();
  const { state } = useLocation();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post<AuthResponse>('/auth/reset-password', { email, code, newPassword });
      signIn(data.token, data.user);
    } catch (err) {
      setError(getErrorMessage(err));
      setLoading(false);
    }
  };

  return (
    <AuthCard title="Reset your password" subtitle="Get a password reset code from your mentor and set a new password">
      {error && <div className={errorBoxClass} role="alert">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="reset-email" className={labelClass}>Email</label>
          <input id="reset-email" type="email" required autoComplete="username" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={inputClass} />
        </div>
        <div>
          <label htmlFor="reset-code" className={labelClass}>Reset code</label>
          <input id="reset-code" type="text" required maxLength={40} autoComplete="one-time-code" spellCheck={false}
            value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="RST-XXXX-XXXX"
            autoCapitalize="characters" className={`${inputClass} font-mono tracking-wide`} />
          <p className={`${hintClass} mt-1.5`}>The code works once and for 1 hour only.</p>
        </div>
        <div>
          <label htmlFor="reset-password" className={labelClass}>New password</label>
          <input id="reset-password" type="password" required minLength={8} maxLength={128} autoComplete="new-password"
            value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputClass} />
          <p className={`${hintClass} mt-1.5`}>At least 8 characters. Sessions on other devices will be signed out.</p>
        </div>
        <button type="submit" disabled={loading} className={`w-full ${primaryButtonClass}`}>
          {loading ? 'Please wait...' : 'Update password and sign in'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        Are you a mentor? Contact your coordinator.
      </p>
      <p className="mt-2 text-center text-sm text-muted">
        <Link to={PATHS.login} state={state} className={linkClass}>Back to sign in</Link>
      </p>
    </AuthCard>
  );
}

const ROLES: { value: Role; label: string }[] = [
  { value: 'mentee', label: 'Mentee' },
  { value: 'mentor', label: 'Mentor' },
];

export function RegisterPage() {
  const { signIn } = useAuth();
  const { state } = useLocation();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('mentee');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post<AuthResponse>('/auth/register', { fullName, email, password, role, code });
      signIn(data.token, data.user);
    } catch (err) {
      setError(getErrorMessage(err));
      setLoading(false);
    }
  };

  return (
    <AuthCard title="Create an account" subtitle={SUBTITLE}>
      {error && <div className={errorBoxClass} role="alert">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <fieldset>
          <legend className={labelClass}>Your role</legend>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-surface-2 border border-line">
            {ROLES.map((r) => (
              <label key={r.value}
                className="relative flex items-center justify-center py-2 rounded-md text-sm font-medium cursor-pointer text-muted transition-colors has-[:checked]:bg-raised has-[:checked]:text-primary-ink has-[:checked]:shadow-[0_1px_3px_rgb(0_0_0/0.12)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary-ink">
                <input type="radio" name="role" value={r.value} checked={role === r.value}
                  onChange={() => setRole(r.value)} className="sr-only" />
                {r.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="fullName" className={labelClass}>Full name</label>
          <input id="fullName" type="text" required minLength={3} maxLength={80} autoComplete="name" value={fullName}
            onChange={(e) => setFullName(e.target.value)} placeholder="e.g. Jane Doe" className={inputClass} />
        </div>
        <div>
          <label htmlFor="email" className={labelClass}>Email</label>
          <input id="email" type="email" required autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={inputClass} />
        </div>
        <div>
          <label htmlFor="password" className={labelClass}>Password</label>
          <input id="password" type="password" required minLength={8} autoComplete="new-password" value={password}
            onChange={(e) => setPassword(e.target.value)} aria-describedby="password-hint" className={inputClass} />
          <p id="password-hint" className={`${hintClass} mt-1.5`}>At least 8 characters.</p>
        </div>
        <div>
          <label htmlFor="code" className={labelClass}>
            {role === 'mentee' ? 'Your mentor\'s group code' : 'Mentor invite code'}
          </label>
          <input id="code" type="text" required maxLength={40} autoComplete="off" spellCheck={false} value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())} aria-describedby="code-hint"
            placeholder={role === 'mentee' ? 'GRP-7KQ2-X9PA' : 'MNT-4HZ8-QW2N'}
            autoCapitalize="characters" className={`${inputClass} font-mono tracking-wide`} />
          <p id="code-hint" className={`${hintClass} mt-1.5`}>
            {role === 'mentee'
              ? 'Get the code from your mentor. After you register, your mentor will approve your request to join.'
              : 'A one-time code the coordinator gave you personally.'}
          </p>
        </div>

        <button type="submit" disabled={loading} className={`w-full ${primaryButtonClass}`}>
          {loading ? 'Please wait...' : 'Register'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        Already have an account? <Link to={PATHS.login} state={state} className={linkClass}>Sign in</Link>
      </p>
      <p className="mt-2 text-center text-sm text-muted">
        To see how your data is stored, read the <Link to={PATHS.privacy} className={linkClass}>privacy notice</Link>.
      </p>
    </AuthCard>
  );
}
