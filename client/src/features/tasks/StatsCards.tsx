import { AlertTriangle, Clock, Inbox, type LucideIcon } from 'lucide-react';
import type { TaskItem, User } from '../../types';
import { panelClass } from '../../components/ui';
import { URGENT_HOURS, effectiveStatus, isDueSoon, isTaskOverdue, showsReview, type FocusSection } from './taskMeta';

// Count badge: empty, filled and selected states
const TONE = {
  danger: { badge: 'bg-danger-soft text-danger-ink', pressed: 'bg-danger-soft text-danger-ink', solid: 'bg-danger text-white' },
  accent: { badge: 'bg-accent-soft text-accent-ink', pressed: 'bg-accent-soft text-accent-ink', solid: 'bg-accent text-on-accent' },
};

/** Progress bar with three filter buttons below it: late, 48 hours, review */
export function StatsCards({ tasks, user, now, archivedCount = 0, section, onSection }: {
  tasks: TaskItem[];
  user: User;
  now: number;
  archivedCount?: number;
  section: FocusSection | null;
  onSection: (s: FocusSection | null) => void;
}) {
  // Archived tasks are all completed work: they count towards progress
  const total = tasks.length + archivedCount;
  const done = tasks.filter((t) => effectiveStatus(t, user) === 'done').length + archivedCount;
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  // Mentor: submissions awaiting review; mentee: their own work in review
  const review =
    user.role === 'mentor'
      ? tasks.reduce((n, t) => n + (t.assignees ?? []).filter((a) => a.status === 'submitted').length, 0)
      : tasks.filter((t) => t.type !== 'personal' && effectiveStatus(t, user) === 'submitted').length;

  const filters: { key: FocusSection; n: number; Icon: LucideIcon; label: string; long: string; title: string; tone: keyof typeof TONE }[] = [
    { key: 'overdue', n: tasks.filter((t) => isTaskOverdue(t, user, now)).length, Icon: AlertTriangle, label: 'Late', long: 'Late', title: 'Tasks past their deadline', tone: 'danger' },
    { key: 'soon', n: tasks.filter((t) => isDueSoon(t, user, now)).length, Icon: Clock, label: `${URGENT_HOURS} h`, long: `${URGENT_HOURS} h left`, title: `Tasks due within ${URGENT_HOURS} hours`, tone: 'accent' },
    { key: 'review', n: review, Icon: Inbox, label: user.role === 'mentor' ? 'Review' : 'In review', long: user.role === 'mentor' ? 'Awaiting review' : 'In review', title: user.role === 'mentor' ? 'Submissions awaiting your review' : 'Your work in your mentor\'s review', tone: 'accent' },
  ];
  const shown = filters.filter(({ key }) => key !== 'review' || section === 'review' || showsReview(user, tasks));

  return (
    <div className="space-y-3">
      <section aria-label="Overall progress" className={`px-4 sm:px-5 py-4 ${panelClass}`}>
        {/* On narrow screens the counter wraps to the second line as a whole, words are not split */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-sm">
          <span className="font-medium whitespace-nowrap">Overall progress</span>
          <span className="nums text-muted whitespace-nowrap">
            <b className="text-ink font-semibold">{done}</b> / {total} done · {percent}%
          </span>
        </div>
        <div className="mt-2 h-2 rounded-full bg-divider overflow-hidden" role="progressbar"
          aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Overall progress">
          <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out" style={{ width: `${percent}%` }} />
        </div>
      </section>

      {/* Segmented bar: pressing keeps only that section, pressing again brings everything back. Zero counts are dimmed */}
      <div role="group" aria-label="Filter by section" className="grid grid-flow-col auto-cols-fr gap-1 p-1 rounded-xl border border-line bg-surface">
        {shown.map(({ key, n, Icon, label, long, title, tone }) => {
          const pressed = section === key;
          const empty = n === 0 && !pressed;
          return (
            <button key={key} type="button" disabled={empty} aria-pressed={pressed} aria-label={`${title}: ${n}`}
              onClick={() => onSection(pressed ? null : key)}
              className={`min-w-0 inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-lg px-1.5 sm:px-3 py-2 pointer-coarse:py-3 text-sm font-medium whitespace-nowrap transition-colors ${
                empty ? 'text-muted cursor-default' : pressed ? TONE[tone].pressed : 'text-ink hover:bg-surface-2 cursor-pointer'
              }`}>
              <Icon className="hidden sm:block w-4 h-4 shrink-0 opacity-80" aria-hidden />
              {/* Short name on phones, full name on wide screens */}
              <span className="sm:hidden">{label}</span>
              <span className="hidden sm:inline">{long}</span>
              <span className={`nums min-w-4 h-4 px-1 rounded-full text-[11px] leading-none font-semibold inline-flex items-center justify-center ${
                empty ? 'bg-surface-2 text-muted' : pressed ? TONE[tone].solid : TONE[tone].badge
              }`}>
                {n}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
