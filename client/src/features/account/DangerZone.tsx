import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { getErrorMessage } from '../../services/api';
import { useAuth, useCurrentUser } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { PATHS } from '../../routes/paths';
import { dangerButtonClass, hintClass, inputClass, labelClass, panelClass, secondaryButtonClass } from '../../components/ui';

const CONFIRM_WORD = 'DELETE';

/** Profile: ending every session and deleting the account */
export function DangerZone() {
  const user = useCurrentUser();
  const { signOut, deleteAccount } = useAuth();
  const { error } = useFeedback();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<'sessions' | 'account' | null>(null);
  const [typed, setTyped] = useState('');

  const run = async (action: 'sessions' | 'account', request: () => Promise<void>) => {
    setBusy(action);
    try {
      await request();
      navigate(PATHS.login, { replace: true });
    } catch (err) {
      error(getErrorMessage(err));
      setBusy(null);
    }
  };

  const signOutEverywhere = () =>
    run('sessions', async () => {
      await api.post('/auth/sign-out-all');
      signOut();
    });

  const remove = (e: FormEvent) => {
    e.preventDefault();
    if (typed === CONFIRM_WORD) run('account', deleteAccount);
  };

  return (
    <>
      <section className={`p-5 sm:p-6 ${panelClass}`}>
        <h2 className="text-lg font-semibold">Sessions</h2>
        <p className={`${hintClass} mt-1 mb-4`}>
          Lost a phone or used a shared computer? This signs you out everywhere, this device included.
        </p>
        <button type="button" disabled={busy !== null} onClick={signOutEverywhere} className={`max-sm:w-full ${secondaryButtonClass}`}>
          {busy === 'sessions' ? 'Please wait...' : 'Sign out on all devices'}
        </button>
      </section>

      <section className="p-5 sm:p-6 bg-surface border border-danger/30 rounded-xl">
        <h2 className="text-lg font-semibold text-danger-ink">Delete account</h2>
        <p className={`${hintClass} mt-1`}>
          Your profile, tasks, submissions, comments, notifications and files are deleted. This cannot be undone.
        </p>
        {user.role === 'mentor' && (
          <p className="mt-3 p-3 rounded-lg bg-danger-soft text-danger-ink text-sm">
            Your group will be closed: the group and its tasks are deleted for everyone. Your mentees keep their accounts and
            personal tasks.
          </p>
        )}
        <form onSubmit={remove} className="mt-4 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-48">
            <label htmlFor="confirm-delete" className={labelClass}>Type {CONFIRM_WORD} to confirm</label>
            <input id="confirm-delete" type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false}
              value={typed} onChange={(e) => setTyped(e.target.value)} className={inputClass} />
          </div>
          <button type="submit" disabled={busy !== null || typed !== CONFIRM_WORD} className={`max-sm:w-full ${dangerButtonClass}`}>
            {busy === 'account' ? 'Deleting...' : 'Delete account'}
          </button>
        </form>
      </section>
    </>
  );
}
