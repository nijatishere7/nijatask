import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import api, { getErrorMessage } from '../services/api';
import { useAuth, useCurrentUser } from '../context/AuthContext';
import { useFeedback } from '../context/FeedbackContext';
import { AuthCard } from '../components/AuthCard';
import { primaryButtonClass, secondaryButtonClass } from '../components/ui';
import { useGroupAction } from '../features/group/useGroupAction';
import { PATHS } from '../routes/paths';
import type { GroupInvite, User } from '../types';

/** The page behind an invite link (/join/GRP-...). Nothing is sent before the user confirms. */
export function JoinPage() {
  const { code = '' } = useParams();
  const user = useCurrentUser();
  const { signOut } = useAuth();

  if (user.isDemo) {
    return (
      <Message text="You're in the demo. Sign out to join a real group.">
        {/* No navigation here: the RequireAuth guard remembers this page and returns to it after the next sign-in */}
        <button type="button" onClick={signOut} className={primaryButtonClass}>Sign out</button>
        <Link to={PATHS.home} className={secondaryButtonClass}>Back to tasks</Link>
      </Message>
    );
  }
  if (user.role === 'mentor') {
    return <Message text="You run a group. Close it first to join another."><MyGroupLink /></Message>;
  }
  if (user.mentorLinkStatus === 'pending') {
    return (
      <Message text={`Your request to join ${user.mentorName ?? 'a mentor'}'s group is waiting for approval. To join another group, cancel it first.`}>
        <MyGroupLink />
      </Message>
    );
  }
  return <Invite key={`${code} ${user.mentorId}`} code={code} user={user} />;
}

function Invite({ code, user }: { code: string; user: User }) {
  const navigate = useNavigate();
  const { confirm } = useFeedback();
  const { busy, run } = useGroupAction();
  const [invite, setInvite] = useState<GroupInvite | null>(null);
  const [failure, setFailure] = useState<{ text: string; badCode: boolean } | null>(null);

  const load = useCallback(() => {
    api
      .get<GroupInvite>(`/group/invite/${encodeURIComponent(code)}`)
      .then(({ data }) => setInvite(data))
      .catch((err) => setFailure({ text: getErrorMessage(err), badCode: axios.isAxiosError(err) && err.response?.status === 400 }));
  }, [code]);
  useEffect(load, [load]);

  if (failure) {
    return (
      <Message text={failure.text}>
        {!failure.badCode && (
          <button type="button" onClick={() => { setFailure(null); load(); }} className={primaryButtonClass}>Try again</button>
        )}
        <MyGroupLink />
      </Message>
    );
  }
  if (!invite) {
    return (
      <AuthCard title="Join a group">
        <p role="status" className="text-sm text-muted">Loading...</p>
      </AuthCard>
    );
  }
  if (invite.joined) return <Message text={`You're already in ${invite.mentorName}'s group.`}><MyGroupLink /></Message>;

  const send = async () => {
    if (user.mentorLinkStatus === 'approved') {
      const ok = await confirm({
        title: 'Switch mentor?',
        message: `You will immediately lose access to the tasks of your current mentor${user.mentorName ? ` (${user.mentorName})` : ''}. You will wait for approval until the new mentor accepts you.`,
        confirmText: 'Yes, switch',
        danger: true,
      });
      if (!ok) return;
    }
    if (await run(() => api.post<User>('/auth/join-mentor', { code }), 'Request sent')) navigate(PATHS.group, { replace: true });
  };

  return (
    <AuthCard
      title={<span className="break-words">Join {invite.mentorName}'s group?</span>}
      subtitle={<span className="break-words">{invite.mentorName} will see your name, your email and your work on the tasks they give you.</span>}
    >
      <div className="grid gap-2">
        <button type="button" disabled={busy} onClick={send} className={primaryButtonClass}>
          {busy ? 'Please wait...' : 'Send request'}
        </button>
        <Link to={PATHS.home} className={secondaryButtonClass}>Not now</Link>
      </div>
    </AuthCard>
  );
}

function Message({ text, children }: { text: string; children: ReactNode }) {
  return (
    <AuthCard title="Join a group" subtitle={<span className="break-words">{text}</span>}>
      <div className="grid gap-2">{children}</div>
    </AuthCard>
  );
}

const MyGroupLink = () => <Link to={PATHS.group} className={secondaryButtonClass}>Go to My group</Link>;
