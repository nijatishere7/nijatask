import { Clock } from 'lucide-react';
import api from '../../services/api';
import { useCurrentUser } from '../../context/AuthContext';
import { hintClass, panelClass, secondaryButtonClass } from '../../components/ui';
import type { User } from '../../types';
import { useGroupAction } from './useGroupAction';

/** My group while the mentor has not answered yet. The page changes by itself after the answer (see RequireAuth). */
export function PendingNotice() {
  const user = useCurrentUser();
  const { busy, run } = useGroupAction();

  return (
    <section className={`p-5 sm:p-6 ${panelClass}`}>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Clock className="w-5 h-5 shrink-0 text-accent" aria-hidden /> Waiting for approval
      </h2>
      <p className={`${hintClass} mt-1 max-w-prose`}>
        You asked to join <b className="text-ink break-words">{user.mentorName ?? 'a mentor'}</b>'s group. Its tasks appear once your request is
        approved. Until then you can keep using your own tasks.
      </p>
      {!user.isDemo && (
        <button type="button" disabled={busy} onClick={() => run(() => api.post<User>('/group/leave'), 'Request cancelled')}
          className={`mt-4 max-sm:w-full ${secondaryButtonClass}`}>
          {busy ? 'Please wait...' : 'Cancel request'}
        </button>
      )}
    </section>
  );
}
