import { useCurrentUser } from '../context/AuthContext';
import { Link } from 'react-router-dom';
import { PATHS } from '../routes/paths';
import { BookOpen, ChevronRight, ScrollText, ShieldCheck, type LucideIcon } from 'lucide-react';
import { hintClass, panelClass } from '../components/ui';
import { JoinCodeForm } from '../features/group/JoinCodeForm';
import { InstallCard } from '../features/install/InstallCard';
import { PushSettings } from '../features/notifications/PushSettings';
import { EditName } from '../features/account/EditName';
import { DangerZone } from '../features/account/DangerZone';
import { FileSpaceCard } from '../features/account/FileSpaceCard';

export function ProfilePage() {
  const user = useCurrentUser();
  const inMentorsGroup = user.mentorLinkStatus === 'approved';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      <h1 className="sr-only">Profile</h1>
      <section className={`p-5 sm:p-6 ${panelClass}`}>
        <h2 className="text-lg font-semibold mb-4">Account details</h2>
        {!user.isDemo && (
          <div className="mb-2">
            <EditName key={user.fullName} />
          </div>
        )}
        <dl className="text-sm divide-y divide-divider">
          {user.isDemo && <Row label="Full name" value={user.fullName} />}
          <Row label="Email" value={user.email} />
          {(user.role === 'mentor' || inMentorsGroup) && <Row label="Role" value={user.role === 'mentor' ? 'Mentor' : 'Mentee'} />}
          {inMentorsGroup && <Row label="Mentor" value={user.mentorName ?? '—'} />}
          {user.role === 'mentor' && <Row label="Group code" value={user.inviteCode ?? '—'} mono />}
        </dl>
        {!user.isDemo && <p className={`${hintClass} mt-2`}>Your email comes from your Google account.</p>}
        <ul className="mt-4 border-t border-divider divide-y divide-divider text-sm">
          <DocLink to={PATHS.privacy} Icon={ShieldCheck} title="Privacy notice" hint="What is stored and who can see it" />
          <DocLink to={PATHS.terms} Icon={ScrollText} title="Terms" hint="The rules for using the app" />
          <DocLink to={PATHS.guide} Icon={BookOpen} title="User guide" hint="How to use the app" />
        </ul>
      </section>

      <div className="space-y-6 min-w-0">
        <InstallCard />
        {user.isDemo ? (
          <p className={`p-5 sm:p-6 ${panelClass} ${hintClass}`}>
            Demo accounts are shared, so they can’t be renamed or deleted, and push notifications are disabled.
          </p>
        ) : (
          <>
            <PushSettings />
            <FileSpaceCard />
            {inMentorsGroup && (
              <section className={`p-5 sm:p-6 ${panelClass}`}>
                <h2 className="text-lg font-semibold">Switch to another mentor</h2>
                <p className={`${hintClass} mt-1 mb-4`}>
                  You leave your current group as soon as you send the request. Your personal tasks stay.
                </p>
                <JoinCodeForm label="New mentor's group code" />
              </section>
            )}
            <DangerZone />
          </>
        )}
      </div>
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
