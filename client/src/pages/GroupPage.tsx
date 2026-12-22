import { useCallback, useEffect, useState } from 'react';
import api, { getErrorMessage } from '../services/api';
import { useCurrentUser } from '../context/AuthContext';
import { useFeedback } from '../context/FeedbackContext';
import { useLayoutContext } from '../layouts/AppLayout';
import { MyMentorPanel } from '../features/group/MyMentorPanel';
import { PendingNotice } from '../features/group/PendingNotice';
import { SoloGroupPanel } from '../features/group/SoloGroupPanel';
import { MentorPanel } from '../features/mentor/MentorPanel';
import { MenteeRow } from '../features/mentor/MenteeRow';
import { hintClass, panelClass } from '../components/ui';
import type { MenteeProgress } from '../types';

/** "My group": what it shows depends on whether the user runs a group, is in one, has asked to join one or is on their own */
export function GroupPage() {
  const user = useCurrentUser();
  return (
    <>
      <h1 className="sr-only">My group</h1>
      {user.role === 'mentor' ? (
        <MentorGroup />
      ) : user.mentorLinkStatus === 'approved' ? (
        <MyMentorPanel />
      ) : user.mentorLinkStatus === 'pending' ? (
        <PendingNotice />
      ) : (
        <SoloGroupPanel />
      )}
    </>
  );
}

/** The mentor's view: group code, join requests, mentees' progress */
function MentorGroup() {
  const { inviteCode } = useCurrentUser();
  const { error } = useFeedback();
  const { refreshPendingCount } = useLayoutContext();
  const [progress, setProgress] = useState<MenteeProgress[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<MenteeProgress[]>('/tasks/mentees-progress')
      .then(({ data }) => setProgress(data))
      .catch((err) => error(getErrorMessage(err, 'Progress could not be loaded')))
      .finally(() => setLoading(false));
  }, [error]);

  const onMembersChanged = useCallback(() => {
    refreshPendingCount();
    api
      .get<MenteeProgress[]>('/tasks/mentees-progress')
      .then(({ data }) => setProgress(data))
      .catch((err) => error(getErrorMessage(err, 'Progress could not be loaded')));
  }, [refreshPendingCount, error]);

  // Those furthest behind come first
  const sorted = [...progress].sort((a, b) => b.overdueTasks - a.overdueTasks || a.completionRate - b.completionRate);

  return (
    <>
      <MentorPanel onMembersChanged={onMembersChanged} />

      {/* On phones the mentee cards sit directly on the page: a card inside a card made the spacing double */}
      <section className={`max-sm:border-0 max-sm:bg-transparent max-sm:rounded-none sm:p-6 ${panelClass}`} aria-busy={loading}>
        <h2 className="text-lg font-semibold">
          Mentees {!loading && <span className="nums text-muted font-normal">({sorted.length})</span>}
        </h2>
        <p className={`${hintClass} mt-1 mb-4`}>
          Progress covers group and private tasks, with those furthest behind first. Tap a mentee's card to view their tasks.
        </p>

        {loading ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => <div key={i} className="h-12 rounded-lg bg-surface-2 animate-pulse" />)}
          </div>
        ) : sorted.length === 0 ? (
          <p className="text-sm text-muted">You have no approved mentees yet.{inviteCode && ' Share the group code above with your mentees.'}</p>
        ) : (
          <ul className="space-y-2">
            {sorted.map((m) => (
              <MenteeRow key={m.menteeId} mentee={m} onRemoved={onMembersChanged} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
