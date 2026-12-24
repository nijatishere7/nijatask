import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Link2, RefreshCw, X } from 'lucide-react';
import api, { getErrorMessage } from '../../services/api';
import { useAuth, useCurrentUser } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { joinPath } from '../../routes/paths';
import { hintClass, iconButtonClass, panelClass, smallPrimaryButtonClass, smallSecondaryButtonClass } from '../../components/ui';
import { useGroupAction } from '../group/useGroupAction';
import type { MentorMentees, User } from '../../types';

/** For mentors: the group code, join requests and closing the group (managing mentees lives in MenteeRow) */
export function MentorPanel({ onMembersChanged }: { onMembersChanged: () => void }) {
  const user = useCurrentUser();
  const { setUser } = useAuth();
  const { success, error, confirm } = useFeedback();
  const [mentees, setMentees] = useState<MentorMentees>({ pending: [], approved: [] });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [rotating, setRotating] = useState(false);
  const { busy: closing, run } = useGroupAction();

  const load = useCallback(async () => {
    const { data } = await api.get<MentorMentees>('/mentor/mentees');
    setMentees(data);
  }, []);

  useEffect(() => {
    api
      .get<MentorMentees>('/mentor/mentees')
      .then(({ data }) => setMentees(data))
      .catch((err) => error(getErrorMessage(err, 'Mentees could not be loaded')));
  }, [error]);

  const act = async (id: string, request: () => Promise<unknown>, okMessage: string) => {
    setBusyId(id);
    try {
      await request();
      success(okMessage);
      await load();
      onMembersChanged();
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const approve = (id: string, name: string) =>
    act(id, () => api.post(`/mentor/mentees/${id}/approve`), `${name} was accepted into the group`);

  const reject = async (id: string, name: string) => {
    const ok = await confirm({
      title: 'Reject this request?',
      message: `${name} will not join your group. They can send a new request if they want.`,
      confirmText: 'Reject',
      danger: true,
    });
    if (ok) act(id, () => api.post(`/mentor/mentees/${id}/reject`), 'Request rejected');
  };

  const copy = async (what: 'code' | 'link', code: string) => {
    try {
      await navigator.clipboard.writeText(what === 'link' ? window.location.origin + joinPath(code) : code);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      error(`Could not copy the ${what}, select the code and copy it manually`);
    }
  };

  const closeGroup = async () => {
    const ok = await confirm({
      title: 'Close the group?',
      message: 'All group and private tasks, submissions and files will be deleted. Mentees keep their personal tasks.',
      confirmText: 'Close group',
      danger: true,
    });
    if (ok) await run(() => api.delete<User>('/group'), 'Group closed');
  };

  const rotateCode = async () => {
    const ok = await confirm({
      title: 'Create a new group code?',
      message: 'The old code stops working immediately. Mentees who already joined are not affected.',
      confirmText: 'Create new code',
    });
    if (!ok) return;
    setRotating(true);
    try {
      const { data } = await api.post<{ inviteCode: string }>('/mentor/invite-code/rotate');
      setUser({ ...user, inviteCode: data.inviteCode });
      success('New group code created');
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setRotating(false);
    }
  };

  return (
    <section className={`p-5 sm:p-6 space-y-6 ${panelClass}`} aria-labelledby="group-code-title">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-prose">
          <h2 id="group-code-title" className="text-lg font-semibold">Group code</h2>
          {/* Without a code the group was being closed and something interrupted it */}
          <p className={`${hintClass} mt-1`}>
            {user.isDemo
              ? 'Mentees use this code to join a group. This is the demo group: it can\'t be joined or closed, and its mentees can\'t be removed.'
              : user.inviteCode
              ? 'Share the code or the invite link with your mentees. Anyone who joins enters the group after you approve them.'
              : 'Closing the group did not finish, so nobody can join it.'}
          </p>
        </div>
        {/* On phones: code + copy on one line, the labelled buttons below at full width */}
        {user.inviteCode && (
          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            <code className="flex-1 sm:flex-none text-center px-3.5 py-2 rounded-lg bg-primary-soft border border-primary-ink/20 font-mono text-base font-semibold tracking-wider text-primary-ink select-all">
              {user.inviteCode}
            </code>
            <button type="button" onClick={() => copy('code', user.inviteCode!)} title="Copy code" aria-label="Copy code" className={iconButtonClass}>
              {copied === 'code' ? <Check className="w-4 h-4 text-success-ink" /> : <Copy className="w-4 h-4" />}
            </button>
            {!user.isDemo && (
              <>
                <button type="button" onClick={() => copy('link', user.inviteCode!)} className={`w-full sm:w-auto sm:ml-2 ${smallSecondaryButtonClass}`}>
                  {copied === 'link' ? <Check className="w-3.5 h-3.5" aria-hidden /> : <Link2 className="w-3.5 h-3.5" aria-hidden />} Copy invite link
                </button>
                {/* Invalidates the old code: kept apart from copy and labelled with text */}
                <button type="button" onClick={rotateCode} disabled={rotating} className={`w-full sm:w-auto ${smallSecondaryButtonClass}`}>
                  <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} aria-hidden /> New code
                </button>
              </>
            )}
            <span className="sr-only" aria-live="polite">{copied === 'code' ? 'Code copied' : copied === 'link' ? 'Link copied' : ''}</span>
          </div>
        )}
      </div>

      {mentees.pending.length > 0 && (
        <div className="rounded-lg bg-surface-2 border border-line p-4">
          <h3 className="text-sm font-semibold text-ink">
            Waiting for approval <span className="nums">({mentees.pending.length})</span>
          </h3>
          <ul className="mt-2 divide-y divide-line">
            {mentees.pending.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <div className="min-w-0">
                  <span className="block font-medium break-words">{m.fullName}</span>
                  <span className="block text-xs text-muted break-all">{m.email}</span>
                </div>
                <div className="flex gap-2">
                  <button type="button" disabled={busyId === m.id} onClick={() => reject(m.id, m.fullName)} className={smallSecondaryButtonClass}>
                    <X className="w-3.5 h-3.5" aria-hidden /> Reject
                  </button>
                  <button type="button" disabled={busyId === m.id} onClick={() => approve(m.id, m.fullName)} className={smallPrimaryButtonClass}>
                    <Check className="w-3.5 h-3.5" aria-hidden /> Approve
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!user.isDemo && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-divider pt-4">
          <p className={hintClass}>
            {user.inviteCode ? 'If you no longer need the group, you can close it.' : 'Close the group again to finish.'}
          </p>
          <button type="button" disabled={closing} onClick={closeGroup} className={`max-sm:w-full ${smallSecondaryButtonClass}`}>
            {closing ? 'Please wait...' : 'Close group'}
          </button>
        </div>
      )}
    </section>
  );
}
