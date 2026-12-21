import React, { useState } from 'react';
import api, { getErrorMessage } from '../services/api';
import { useAuth, useCurrentUser } from '../context/AuthContext';
import { useFeedback } from '../context/FeedbackContext';
import { ChangePasswordForm } from '../components/ChangePasswordForm';
import { Link } from 'react-router-dom';
import { PATHS } from '../routes/paths';
import { BookOpen, ChevronRight, ShieldCheck, type LucideIcon } from 'lucide-react';
import { hintClass, inputClass, labelClass, panelClass, secondaryButtonClass } from '../components/ui';
import type { User } from '../types';
import { PushSettings } from '../features/notifications/PushSettings';

export function ProfilePage() {
  const user = useCurrentUser();
  const { success } = useFeedback();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <h1 className="sr-only">Profile</h1>
      <section className={`p-5 sm:p-6 h-fit ${panelClass}`}>
        <h2 className="text-lg font-semibold mb-4">Account details</h2>
        <dl className="text-sm divide-y divide-line">
          <Row label="Full name" value={user.fullName} />
          <Row label="Email" value={user.email} />
          <Row label="Role" value={user.role === 'mentor' ? 'Mentor' : 'Mentee'} />
          {user.role === 'mentee' && <Row label="Mentor" value={user.mentorName ?? '—'} />}
          {user.role === 'mentor' && <Row label="Group code" value={user.inviteCode ?? '—'} mono />}
        </dl>
        <p className={`${hintClass} mt-4`}>To change your name or email, contact your coordinator.</p>
        <ul className="mt-4 border-t border-line divide-y divide-line text-sm">
          <DocLink to={PATHS.privacy} Icon={ShieldCheck} title="Privacy notice" hint="How your data is stored" />
          <DocLink to={PATHS.guide} Icon={BookOpen} title="User guide" hint="How to use the platform" />
        </ul>
      </section>

      {user.isDemo ? (
        <p className={`${hintClass} lg:col-span-2`}>Password changes are disabled for demo accounts.</p>
      ) : (
        <section className={`p-5 sm:p-6 ${panelClass}`}>
          <h2 className="text-lg font-semibold">Change your password</h2>
          <p className={`${hintClass} mt-1 mb-4`}>Changing your password signs out sessions on other devices.</p>
          <ChangePasswordForm onDone={() => success('Password changed')} />
        </section>
      )}

      {user.isDemo ? (
        <p className={`${hintClass} lg:col-span-2`}>Push notifications are disabled for demo accounts.</p>
      ) : (
        <PushSettings />
      )}

      {user.role === 'mentee' && !user.isDemo && <ChangeMentorSection user={user} />}
    </div>
  );
}

function DocLink({ to, Icon, title, hint }: { to: string; Icon: LucideIcon; title: string; hint: string }) {
  return (
    <li>
      <Link to={to} className="group flex items-center gap-3 py-3 rounded-lg">
        <Icon className="w-5 h-5 shrink-0 text-primary-ink" aria-hidden />
        <span className="flex-1 min-w-0">
          <span className="block font-medium text-ink group-hover:text-primary-ink">{title}</span>
          <span className="block text-muted">{hint}</span>
        </span>
        <ChevronRight className="w-4 h-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </li>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="text-muted">{label}</dt>
      <dd className={`text-right break-all font-medium ${mono ? 'font-mono tracking-wide text-primary-ink' : ''}`}>{value}</dd>
    </div>
  );
}

/** If a mentee wants to switch to another mentor: enters the new code and waits until the new mentor approves */
function ChangeMentorSection({ user }: { user: User }) {
  const { setUser } = useAuth();
  const { error, confirm } = useFeedback();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await confirm({
      title: 'Switch mentor?',
      message: `You will immediately lose access to the tasks of your current mentor${user.mentorName ? ` (${user.mentorName})` : ''}. You will wait for approval until the new mentor accepts you.`,
      confirmText: 'Yes, switch',
      danger: true,
    });
    if (!ok) return;

    setLoading(true);
    try {
      const { data } = await api.post<User>('/auth/join-mentor', { code });
      setUser(data); // status becomes "pending"; the route guard redirects to the waiting page
    } catch (err) {
      error(getErrorMessage(err));
      setLoading(false);
    }
  };

  return (
    <section className={`p-5 sm:p-6 lg:col-span-2 ${panelClass}`}>
      <h2 className="text-lg font-semibold">Switch to another mentor</h2>
      <p className={`${hintClass} mt-1 mb-4`}>Only use this if you have agreed it with your coordinator.</p>
      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-56">
          <label htmlFor="new-mentor-code" className={labelClass}>New mentor's group code</label>
          <input id="new-mentor-code" type="text" required maxLength={40} autoComplete="off" spellCheck={false}
            value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="GRP-7KQ2-X9PA"
            autoCapitalize="characters" className={`${inputClass} font-mono tracking-wide`} />
        </div>
        <button type="submit" disabled={loading} className={`max-sm:w-full ${secondaryButtonClass}`}>
          {loading ? 'Please wait...' : 'Send join request'}
        </button>
      </form>
    </section>
  );
}
