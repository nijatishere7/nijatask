import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PATHS } from '../routes/paths';
import { Wordmark } from './Wordmark';
import { linkClass, panelClass } from './ui';

export const docListClass = 'list-disc pl-5 space-y-1.5 marker:text-muted';

export function DocSection({ id, title, children }: { id?: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="space-y-2.5 scroll-mt-6">
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

/** From one text page to another: keeps where to go after signing in */
export function DocLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} state={useLocation().state} className={linkClass}>{children}</Link>;
}

/** Public text pages (privacy, terms, guide): signed-in and signed-out users see the same text */
export function DocLayout({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  const { user } = useAuth();
  const { state } = useLocation(); // where to go after signing in, from the sign-in page
  const back = user ? PATHS.home : PATHS.login;
  return (
    <div className="min-h-dvh bg-ground text-ink flex flex-col items-center gap-5 sm:gap-6 px-4 py-6 sm:py-10 safe-x">
      {/* On a long page the way back is at the top too, not only at the end */}
      <div className="w-full max-w-2xl flex items-center justify-between gap-3">
        <Link to={back} state={state} aria-label="Nijatask home" className="rounded">
          <Wordmark className="text-xl sm:text-2xl" />
        </Link>
        <Link to={back} state={state} className={`inline-flex items-center gap-1 text-sm pointer-coarse:py-3 pointer-coarse:-my-3 ${linkClass}`}>
          <ArrowLeft className="w-4 h-4" aria-hidden /> {user ? 'Tasks' : 'Sign in'}
        </Link>
      </div>
      <main className={`w-full max-w-2xl p-5 sm:p-8 ${panelClass}`}>
        <h1 className="text-xl sm:text-2xl font-bold tracking-[-0.02em]">{title}</h1>
        {subtitle && <p className="text-sm text-muted mt-1.5">{subtitle}</p>}
        <div className="mt-6 space-y-7 text-sm leading-relaxed text-ink [&_p]:max-w-[65ch]">{children}</div>
        <p className="mt-8 pt-5 border-t border-divider text-sm text-muted">
          <Link to={back} state={state} className={linkClass}>
            {user ? 'Back to tasks' : 'Back to sign in'}
          </Link>
        </p>
      </main>
    </div>
  );
}
