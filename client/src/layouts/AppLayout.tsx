import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { ClipboardList, LogOut, UserCircle, Users } from 'lucide-react';
import api from '../services/api';
import { useAuth, useCurrentUser } from '../context/AuthContext';
import { PATHS } from '../routes/paths';
import { NotificationBell } from '../features/notifications/NotificationBell';
import { Wordmark } from '../components/Wordmark';
import { iconButtonClass } from '../components/ui';
import type { MentorMentees } from '../types';

interface LayoutContext {
  /** Refreshes the menu badge after the mentor approves/rejects in the panel */
  refreshPendingCount: () => void;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useLayoutContext = () => useOutletContext<LayoutContext>();

const navClass = ({ isActive }: { isActive: boolean }) =>
  `inline-flex items-center gap-1.5 px-3 max-[359px]:px-2 py-2 pointer-coarse:min-h-11 rounded-lg text-sm max-[359px]:text-xs font-medium transition-colors ${
    isActive ? 'bg-primary-soft text-primary-ink' : 'text-muted hover:text-ink hover:bg-surface-2'
  }`;

export function AppLayout() {
  const user = useCurrentUser();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [pendingCount, setPendingCount] = useState(0);

  const loadPending = useCallback(() => {
    if (user.role !== 'mentor') return;
    api
      .get<MentorMentees>('/mentor/mentees')
      .then(({ data }) => setPendingCount(data.pending.length))
      .catch(() => {
        /* the badge is not critical, fail silently */
      });
  }, [user.role]);

  // On phones the header hides when scrolling down and returns when scrolling up, so it does not take ~13% of a small screen
  const [headerHidden, setHeaderHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 8) return;
      // If something in the header is open (notifications), do not hide it
      setHeaderHidden(y > last && y > 120 && !document.querySelector('header')?.contains(document.activeElement));
      last = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // The header is visible on a new page (updated during render, not in an effect)
  const [headerPath, setHeaderPath] = useState(pathname);
  if (headerPath !== pathname) {
    setHeaderPath(pathname);
    setHeaderHidden(false);
  }

  // Refresh the number of waiting mentees on every page change
  useEffect(() => {
    loadPending();
  }, [loadPending, pathname]);

  const handleLogout = () => {
    signOut();
    navigate(PATHS.login, { replace: true });
  };

  return (
    <div className="min-h-dvh bg-ground text-ink">
      {user.isDemo && (
        <div role="note" className="bg-primary-soft text-primary-ink border-b border-line text-xs sm:text-sm text-center px-3 py-1.5">
          Demo account — shared with other visitors, data resets every 24 hours.
        </div>
      )}
      <header className={`safe-top bg-surface border-b border-line sticky top-0 z-10 max-sm:transition-transform max-sm:duration-200 motion-reduce:transition-none ${
        headerHidden ? 'max-sm:-translate-y-full' : ''
      }`}>
        {/* Phone: row 1 is logo + bell, row 2 is the menu; on wide screens everything is on one row */}
        <div className="safe-x max-w-6xl mx-auto py-2.5 flex flex-wrap items-center gap-x-5 gap-y-2">
            <NavLink to={PATHS.home} aria-label="Nijatask, home" className="rounded order-1">
              <Wordmark />
            </NavLink>
            <nav className="order-3 basis-full sm:order-2 sm:basis-auto flex items-center gap-1 -mx-1 sm:mx-0" aria-label="Main menu">
              <NavLink to={PATHS.home} end className={navClass}>
                <ClipboardList className="w-4 h-4" aria-hidden /> Tasks
              </NavLink>
              <NavLink to={PATHS.group} className={navClass}>
                <Users className="w-4 h-4" aria-hidden /> My group
                {user.role === 'mentor' && pendingCount > 0 && (
                  <span className="nums ml-0.5 min-w-4 h-4 px-1 rounded-full bg-primary text-on-primary text-[11px] leading-none font-bold inline-flex items-center justify-center">
                    {pendingCount}
                    <span className="sr-only"> mentee waiting for approval</span>
                  </span>
                )}
              </NavLink>
              <NavLink to={PATHS.profile} className={navClass}>
                <UserCircle className="w-4 h-4" aria-hidden /> Profile
              </NavLink>
            </nav>

          <div className="order-2 sm:order-3 ml-auto flex items-center gap-2">
            <NotificationBell />
            <div className="hidden sm:block text-right leading-tight px-1">
              <div className="text-sm font-medium">{user.fullName}</div>
              {/* No role for someone who is not in a group */}
              {(user.role === 'mentor' || user.mentorLinkStatus === 'approved') && (
                <div className="text-xs text-muted">
                  {user.role === 'mentor' ? 'Mentor' : user.mentorName ? `Mentor: ${user.mentorName}` : 'Mentee'}
                </div>
              )}
            </div>
            <button type="button" onClick={handleLogout} aria-label="Sign out" title="Sign out" className={iconButtonClass}>
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="safe-x safe-bottom max-w-6xl mx-auto pt-6 space-y-6">
        <Outlet context={{ refreshPendingCount: loadPending } satisfies LayoutContext} />
      </main>
    </div>
  );
}
