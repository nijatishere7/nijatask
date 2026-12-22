import { useCallback, useEffect, useRef } from 'react';
import { Navigate, Outlet, matchPath, useLocation } from 'react-router-dom';
import { WifiOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PATHS, returnPath } from './paths';
import { primaryButtonClass } from '../components/ui';
import { WelcomePage } from '../pages/WelcomePage';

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

const REFRESH_MS = 60_000;
const PENDING_REFRESH_MS = 30_000;

/**
 * A mentor approves, removes a mentee or closes the group while the mentee has the app open. The user is loaded again
 * on page change, on a timer (if the tab is visible) and when returning to the app; more often while a request is pending.
 */
function useUserRefresh() {
  const { user, refresh } = useAuth();
  const { pathname } = useLocation();
  const signedIn = !!user;
  const interval = user?.mentorLinkStatus === 'pending' ? PENDING_REFRESH_MS : REFRESH_MS;
  const last = useRef(0);

  const tick = useCallback(() => {
    // focus and visibilitychange arrive together: no second request within a short interval
    if (document.visibilityState !== 'visible' || Date.now() - last.current < 5000) return;
    last.current = Date.now();
    refresh().catch(() => {
      /* the next attempt will check again */
    });
  }, [refresh]);

  useEffect(() => {
    if (!signedIn) return;
    last.current = Date.now(); // the user has just been loaded
    const timer = setInterval(tick, interval);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [signedIn, interval, tick]);

  useEffect(() => {
    if (signedIn) tick();
  }, [signedIn, pathname, tick]);
}

/** The main part of the app: any signed-in user */
export function RequireAuth() {
  const { user, loading, offline } = useAuth();
  const location = useLocation();
  useUserRefresh();

  if (loading) return <FullScreenLoader />;
  if (!user && offline) return <OfflineScreen />;
  // An invite keeps its own address: it survives a reload and can be opened from an app in a real browser
  if (!user && matchPath(PATHS.join, location.pathname)) return <WelcomePage />;
  if (!user) return <Navigate to={PATHS.login} replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

/** The sign-in page: if already signed in, send the user back to where they came from */
export function GuestOnly() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoader />;
  if (user) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={returnPath(from)} replace />;
  }
  return <Outlet />;
}

/** An address that used to lead to a sign-up or password page. The page to return to after signing in is kept. */
export function ToSignIn() {
  const { state } = useLocation();
  return <Navigate to={PATHS.login} replace state={state} />;
}
