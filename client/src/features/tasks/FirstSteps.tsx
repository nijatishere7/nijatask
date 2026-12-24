import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ClipboardList, Link2, Users, X, type LucideIcon } from 'lucide-react';
import api from '../../services/api';
import { iconButtonClass, panelClass } from '../../components/ui';
import { PATHS } from '../../routes/paths';
import type { User } from '../../types';
import { useGroupAction } from '../group/useGroupAction';

const actionClass =
  'group w-full h-full flex items-start gap-3 rounded-lg border border-line-strong px-4 py-3 text-left text-sm transition-colors hover:bg-surface-2 disabled:opacity-50 disabled:cursor-not-allowed';

/** For someone on their own without tasks: the three ways to start */
export function FirstSteps({ onAddTask, onClose }: { onAddTask: () => void; onClose: () => void }) {
  const navigate = useNavigate();
  const { busy, run } = useGroupAction();

  const createGroup = async () => {
    // My group shows the code and the invite link to share
    if (await run(() => api.post<User>('/group'), 'Group created')) navigate(PATHS.group);
  };

  return (
    <section aria-labelledby="first-steps-title" className={`p-5 sm:p-6 ${panelClass}`}>
      <div className="flex items-start justify-between gap-2 mb-4">
        <h2 id="first-steps-title" className="text-lg font-semibold">Where would you like to start?</h2>
        <button type="button" onClick={onClose} aria-label="Hide first steps" title="Hide"
          className={`-mt-1 -mr-2 pointer-coarse:-mt-2 pointer-coarse:min-w-11 pointer-coarse:min-h-11 ${iconButtonClass}`}>
          <X className="w-4 h-4" aria-hidden />
        </button>
      </div>
      <ul className="grid grid-cols-1 md:grid-cols-3 gap-2 md:gap-3">
        <li>
          <button type="button" onClick={onAddTask} className={actionClass}>
            <Label Icon={ClipboardList} title="Add a task">Something you want to get done, with a deadline.</Label>
          </button>
        </li>
        <li>
          <button type="button" disabled={busy} onClick={createGroup} className={actionClass}>
            <Label Icon={Users} title={busy ? 'Please wait...' : 'Create a group'}>You become the mentor: invite people and review their work.</Label>
          </button>
        </li>
        <li>
          {/* The field with this id takes the focus (see JoinCodeForm) */}
          <Link to={`${PATHS.group}#group-code`} className={actionClass}>
            <Label Icon={Link2} title="Join with a link">You have an invite link or a group code from a mentor.</Label>
          </Link>
        </li>
      </ul>
    </section>
  );
}

function Label({ Icon, title, children }: { Icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <>
      <Icon className="w-5 h-5 shrink-0 text-primary-ink" aria-hidden />
      <span className="min-w-0">
        <span className="block font-medium text-ink group-hover:text-primary-ink">{title}</span>
        <span className="block text-muted">{children}</span>
      </span>
    </>
  );
}
