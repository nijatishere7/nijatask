import React, { useEffect, useState } from 'react';
import { Clock, RefreshCw } from 'lucide-react';
import api, { getErrorMessage } from '../services/api';
import { useAuth, useCurrentUser } from '../context/AuthContext';
import { AuthCard } from '../components/AuthCard';
import { errorBoxClass, inputClass, labelClass, noticeBoxClass, primaryButtonClass, smallSecondaryButtonClass } from '../components/ui';
import type { NotificationList, User } from '../types';

const POLL_MS = 30_000;

/**
 * For a mentee waiting for mentor approval or without a mentor.
 * Once the mentor approves (checked every 30 seconds) the user is moved to the home page automatically.
 */
export function MenteeWaitingPage() {
  const user = useCurrentUser();
  const { setUser, refresh, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [notice, setNotice] = useState('');

  const isPending = user.mentorLinkStatus === 'pending';

  // If the mentor rejected the request or removed the mentee, show the reason here (there is no bell on this page)
  useEffect(() => {
    if (isPending) return;
    api
      .get<NotificationList>('/notifications')
      .then(({ data }) => {
        const n = data.items.find((i) => !i.read && (i.type === 'join_rejected' || i.type === 'removed_from_group'));
        if (!n) return;
        setNotice(n.text);
        api.post(`/notifications/${n.id}/read`).catch(() => {});
      })
      .catch(() => {});
  }, [isPending]);

  useEffect(() => {
    if (!isPending) return;
    const timer = setInterval(() => {
      refresh().catch(() => {
        /* the next attempt will check again */
      });
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [isPending, refresh]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await api.post<User>('/auth/join-mentor', { code });
      setUser(data);
      setCode('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setError('');
    try {
      await refresh();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <AuthCard
      title={
        isPending ? (
          <span className="inline-flex items-center gap-2">
            <Clock className="w-6 h-6 text-accent" aria-hidden /> Waiting for approval
          </span>
        ) : (
          'Join your mentor'
        )
      }
      subtitle={
        isPending ? (
          <>
            {user.fullName}, you will see your tasks once your request to join is approved by your mentor
            {user.mentorName ? <b className="text-ink"> {user.mentorName}</b> : ''}.
          </>
        ) : (
          'You are not linked to a mentor right now. Enter the group code you got from your mentor.'
        )
      }
    >
      {isPending && (
        <button type="button" onClick={handleRefresh} disabled={refreshing} className={`-mt-2 mb-6 ${smallSecondaryButtonClass}`}>
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden /> Check status
        </button>
      )}

      {notice && <div className={noticeBoxClass} role="status">{notice}</div>}
      {error && <div className={errorBoxClass} role="alert">{error}</div>}

      <form onSubmit={handleJoin} className="space-y-4">
        <div>
          <label htmlFor="code" className={labelClass}>
            {isPending ? 'If you entered the wrong code, enter the correct one' : 'Your mentor\'s group code'}
          </label>
          <input id="code" type="text" required maxLength={40} autoComplete="off" spellCheck={false} value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="GRP-7KQ2-X9PA"
            autoCapitalize="characters" className={`${inputClass} font-mono tracking-wide`} />
        </div>
        <button type="submit" disabled={loading} className={`w-full ${primaryButtonClass}`}>
          {loading ? 'Please wait...' : 'Send join request'}
        </button>
      </form>

      <button type="button" onClick={signOut}
        className="mt-5 w-full rounded py-1 text-center text-sm text-muted hover:text-danger-ink transition-colors">
        Sign out
      </button>
    </AuthCard>
  );
}
