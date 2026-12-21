import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { Role, User } from '../types';
import { PATHS } from './paths';
import { primaryButtonClass } from '../components/ui';

const FullScreenLoader = () => (
  <div className="min-h-dvh bg-ground text-muted flex items-center justify-center text-sm" role="status">
    Loading...
  </div>
);

/** Shown when the PWA opens offline, instead of the login page; reloads itself when the connection returns */
function OfflineScreen() {
  useEffect(() => {
    const reload = () => window.location.reload();
    window.addEventListener('online', reload);
    return () => window.removeEventListener('online', reload);
  }, []);
  return (
    <div className="min-h-dvh bg-ground safe-x flex items-center justify-center">
      <div className="max-w-sm text-center space-y-3">
        <WifiOff aria-hidden className="mx-auto size-8 text-muted" />
        <h1 className="text-lg font-semibold text-ink">No internet connection</h1>
        <p className="text-sm text-muted">Connect to the internet to see your tasks. The page will reload by itself when the connection is back.</p>
        <button type="button" onClick={() => window.location.reload()} className={primaryButtonClass}>
          Try again
        </button>
      </div>
    </div>
  );
}

const needsMentorApproval = (u: User) => u.role === 'mentee' && u.mentorLinkStatus !== 'approved';

/** The main part of the app: a signed-in user with a valid password who (for a mentee) has been approved */
export function RequireAuth() {
  const { user, loading, offline } = useAuth();
  const location = useLocation();

  if (loading) return <FullScreenLoader />;
  if (!user && offline) return <OfflineScreen />;
  if (!user) return <Navigate to={PATHS.login} replace state={{ from: location.pathname + location.search }} />;
  if (user.mustChangePassword) return <Navigate to={PATHS.forcePassword} replace />;
  if (needsMentorApproval(user)) return <Navigate to={PATHS.waiting} replace />;
  return <Outlet />;
}

export function RequireRole({ role }: { role: Role }) {
  const { user } = useAuth();
  // Pass the layout's Outlet context (e.g. refreshPendingCount) down to inner pages
  const parentContext = useOutletContext();
  return user?.role === role ? <Outlet context={parentContext} /> : <Navigate to={PATHS.home} replace />;
}

/** Login/register pages: if already signed in, send the user back to where they came from */
export function GuestOnly() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoader />;
  if (user) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from && from !== PATHS.login ? from : PATHS.home} replace />;
  }
  return <Outlet />;
}

/** Forced password change page for a user who signed in with a temporary password */
export function RequirePasswordChange() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to={PATHS.login} replace />;
  if (!user.mustChangePassword) return <Navigate to={PATHS.home} replace />;
  return <Outlet />;
}

/** For a mentee waiting for mentor approval (or without a mentor) */
export function RequirePendingMentee() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to={PATHS.login} replace />;
  if (user.mustChangePassword) return <Navigate to={PATHS.forcePassword} replace />;
  if (!needsMentorApproval(user)) return <Navigate to={PATHS.home} replace />;
  return <Outlet />;
}
