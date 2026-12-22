import api from '../../services/api';
import { useCurrentUser } from '../../context/AuthContext';
import { hintClass, panelClass, primaryButtonClass } from '../../components/ui';
import type { User } from '../../types';
import { JoinCodeForm } from './JoinCodeForm';
import { useGroupAction } from './useGroupAction';

/** My group for someone who is on their own: create a group or join one */
export function SoloGroupPanel() {
  const user = useCurrentUser();
  const { busy, run } = useGroupAction();

  if (user.isDemo) {
    return (
      <section className={`p-5 sm:p-6 ${panelClass}`}>
        <h2 className="text-lg font-semibold">You are not in a group</h2>
        <p className={`${hintClass} mt-1`}>Creating and joining groups is disabled for demo accounts.</p>
      </section>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <section className={`p-5 sm:p-6 ${panelClass}`}>
        <h2 className="text-lg font-semibold">Create a group</h2>
        <p className={`${hintClass} mt-1 mb-4`}>You become the mentor: invite people, give them tasks and review their work.</p>
        <button type="button" disabled={busy} onClick={() => run(() => api.post<User>('/group'), 'Group created')}
          className={`max-sm:w-full ${primaryButtonClass}`}>
          {busy ? 'Please wait...' : 'Create a group'}
        </button>
      </section>

      <section className={`p-5 sm:p-6 ${panelClass}`}>
        <h2 className="text-lg font-semibold">Join a group</h2>
        <p className={`${hintClass} mt-1 mb-4`}>Get the code or the invite link from your mentor. You join after they approve your request.</p>
        <JoinCodeForm label="Group code or invite link" />
      </section>
    </div>
  );
}
