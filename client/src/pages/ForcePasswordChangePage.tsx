import { useAuth, useCurrentUser } from '../context/AuthContext';
import { AuthCard } from '../components/AuthCard';
import { ChangePasswordForm } from '../components/ChangePasswordForm';

/** Forced password change on first sign-in after the password was reset */
export function ForcePasswordChangePage() {
  const user = useCurrentUser();
  const { signOut } = useAuth();

  return (
    <AuthCard
      title="Set a new password"
      subtitle={`${user.fullName}, you signed in with a temporary password. Choose a new password to continue.`}
    >
      <ChangePasswordForm currentLabel="Temporary password" />
      <button type="button" onClick={signOut}
        className="mt-5 w-full rounded py-1 text-center text-sm text-muted hover:text-danger-ink transition-colors">
        Sign out
      </button>
    </AuthCard>
  );
}
