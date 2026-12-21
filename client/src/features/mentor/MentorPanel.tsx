import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, X } from 'lucide-react';
import api, { getErrorMessage } from '../../services/api';
import { useAuth, useCurrentUser } from '../../context/AuthContext';
import { useFeedback } from '../../context/FeedbackContext';
import { hintClass, iconButtonClass, panelClass, smallPrimaryButtonClass, smallSecondaryButtonClass } from '../../components/ui';
import type { MentorMentees } from '../../types';

/** For mentors: the group code and join requests (managing mentees lives in MenteeRow) */
export function MentorPanel({ onMembersChanged }: { onMembersChanged: () => void }) {
  const user = useCurrentUser();
  const { setUser } = useAuth();
  const { success, error, confirm } = useFeedback();
  const [mentees, setMentees] = useState<MentorMentees>({ pending: [], approved: [] });
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [rotating, setRotating] = useState(false);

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

  const copyCode = async () => {
    if (!user.inviteCode) return;
    try {
      await navigator.clipboard.writeText(user.inviteCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      error('Could not copy the code, select and copy it manually');
    }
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
          <p className={`${hintClass} mt-1`}>Share the code with your mentees. Anyone who joins enters the group after you approve them.</p>
        </div>
        {/* On phones: code + copy on one line, "New code" below at full width */}
        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          <code className="flex-1 sm:flex-none text-center px-3.5 py-2 rounded-lg bg-primary-soft border border-primary-ink/20 font-mono text-base font-semibold tracking-wider text-primary-ink select-all">
            {user.inviteCode ?? '—'}
          </code>
          <button type="button" onClick={copyCode} title="Copy code" aria-label="Copy code" className={iconButtonClass}>
            {copied ? <Check className="w-4 h-4 text-primary-ink" /> : <Copy className="w-4 h-4" />}
          </button>
          {/* Invalidates the old code: kept apart from copy and labelled with text */}
          <button type="button" onClick={rotateCode} disabled={rotating}
            className={`w-full sm:w-auto sm:ml-2 ${smallSecondaryButtonClass}`}>
            <RefreshCw className={`w-3.5 h-3.5 ${rotating ? 'animate-spin' : ''}`} aria-hidden /> New code
          </button>
          <span className="sr-only" aria-live="polite">{copied ? 'Code copied' : ''}</span>
        </div>
      </div>

      {mentees.pending.length > 0 && (
        <div className="rounded-lg bg-accent-soft p-4">
          <h3 className="text-sm font-semibold text-accent-ink">
            Waiting for approval <span className="nums">({mentees.pending.length})</span>
          </h3>
          <ul className="mt-2 divide-y divide-accent/20">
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
    </section>
  );
}
