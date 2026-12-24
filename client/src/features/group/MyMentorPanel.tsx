import api from '../../services/api';
import { useCurrentUser } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { hintClass, panelClass, secondaryButtonClass } from '../../components/ui';
import type { User } from '../../types';
import { useGroupAction } from './useGroupAction';

/** My group for an approved mentee: whose group it is, and leaving it */
export function MyMentorPanel() {
  const user = useCurrentUser();
  const { confirm } = useFeedback();
  const { busy, run } = useGroupAction();

  const leave = async () => {
    const ok = await confirm({
      title: 'Leave the group?',
      message: 'You will immediately lose access to the group\'s tasks. Your personal tasks stay. To come back, you need to send a new request.',
      confirmText: 'Leave group',
      danger: true,
    });
    if (ok) await run(() => api.post<User>('/group/leave'), 'You left the group');
  };

  return (
    <section className={`p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 ${panelClass}`}>
      <div className="min-w-0 max-w-prose">
        <h2 className="text-sm text-muted">Your mentor</h2>
        <p className="text-lg font-semibold break-words">{user.mentorName ?? '—'}</p>
        <p className={`${hintClass} mt-1`}>
          {user.isDemo
            ? 'Leaving the group is disabled for demo accounts.'
            : 'Your mentor sees your name, your email and your work on the tasks they give you. Only you see your personal tasks.'}
        </p>
      </div>
      {!user.isDemo && (
        <button type="button" disabled={busy} onClick={leave} className={`max-sm:w-full ${secondaryButtonClass}`}>
          {busy ? 'Please wait...' : 'Leave group'}
        </button>
      )}
    </section>
  );
}
