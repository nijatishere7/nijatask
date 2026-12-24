import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, MoreHorizontal, UserMinus } from 'lucide-react';
import api, { getErrorMessage } from '../../services/api';
import { useCurrentUser } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { iconButtonClass } from '../../components/ui';
import { PATHS } from '../../routes/paths';
import type { MenteeProgress } from '../../types';

const menuItem = 'w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left text-sm hover:bg-surface-2 transition-colors';

/** My group: one mentee card. The card itself leads to the mentee's tasks, management is in the "⋯" menu */
export function MenteeRow({ mentee: m, onRemoved }: { mentee: MenteeProgress; onRemoved: () => void }) {
  const user = useCurrentUser();
  const { success, error, confirm } = useFeedback();
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = `mentee-menu-${m.menteeId}`;

  // Menu: the first item is focused on open; closes on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[data-item]')?.focus();
    const onPointer = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const remove = async () => {
    setMenuOpen(false);
    const ok = await confirm({
      title: `Remove ${m.fullName} from the group?`,
      message: 'The mentee will no longer see your tasks. Task history is not deleted.',
      confirmText: 'Remove',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.delete(`/mentor/mentees/${m.menteeId}`);
      success(`${m.fullName} was removed from the group`);
      onRemoved();
    } catch (err) {
      error(getErrorMessage(err));
      setBusy(false);
    }
  };

  return (
    <li className="rounded-lg border border-line transition-colors hover:border-primary-ink/40 hover:bg-surface-2/50 focus-within:border-primary-ink/40">
      <div className="flex items-start">
        <Link to={`${PATHS.home}?mentee=${m.menteeId}`}
          className="flex-1 min-w-0 rounded-lg p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-[minmax(0,14rem)_1fr_19rem] items-center gap-x-6 gap-y-2">
          <span className="flex items-center gap-1 min-w-0 text-sm font-semibold text-primary-ink">
            <span className="truncate">{m.fullName}</span>
            <ChevronRight className="w-4 h-4 shrink-0" aria-hidden />
            <span className="sr-only">: view their tasks</span>
          </span>
          <span className="flex items-center gap-3">
            <span className="flex-1 h-2 rounded-full bg-surface-2 overflow-hidden" role="progressbar"
              aria-valuenow={m.completionRate} aria-valuemin={0} aria-valuemax={100} aria-label={`${m.fullName}: progress`}>
              <span className="block h-full rounded-full bg-primary" style={{ width: `${m.completionRate}%` }} />
            </span>
            <span className="nums text-sm font-semibold w-10 text-right text-ink">{m.completionRate}%</span>
          </span>
          <span className="nums text-sm text-muted sm:text-right">
            <span className="whitespace-nowrap">{m.doneTasks} / {m.totalTasks} approved</span>
            {/* The space is outside the span: on narrow screens the line breaks before "·" and the text is not cut */}
            {m.awaitingReview > 0 && <> <span className="text-accent-ink font-medium whitespace-nowrap">· {m.awaitingReview} in review</span></>}
            {m.overdueTasks > 0 && <> <span className="text-danger-ink font-medium whitespace-nowrap">· {m.overdueTasks} late</span></>}
            {m.lateSubmissions > 0 && <> <span className="whitespace-nowrap">· {m.lateSubmissions} late submissions</span></>}
          </span>
        </Link>

        {/* The server refuses this for demo accounts */}
        {!user.isDemo && (
          <div ref={menuRef} className="relative shrink-0 p-1.5 sm:p-2.5">
            <button ref={triggerRef} type="button" disabled={busy} onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen} aria-controls={menuId} aria-label={`${m.fullName}: actions`} className={iconButtonClass}>
              <MoreHorizontal className="w-4 h-4" />
            </button>
            {menuOpen && (
              <div id={menuId}
                className="absolute right-1.5 sm:right-2.5 top-full z-20 w-60 p-1 bg-surface border border-line rounded-xl shadow-[0_16px_40px_-12px_rgb(0_0_0/0.3)]">
                <button type="button" data-item onClick={remove} className={`${menuItem} text-danger-ink hover:bg-danger-soft`}>
                  <UserMinus className="w-4 h-4" aria-hidden /> Remove from group
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
