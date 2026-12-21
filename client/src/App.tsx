import { Route, Routes } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { PATHS } from './routes/paths';
import { GuestOnly, RequireAuth, RequirePasswordChange, RequirePendingMentee, RequireRole } from './routes/guards';
import { LoginPage, RegisterPage, ResetPasswordPage } from './pages/AuthPages';
import { ForcePasswordChangePage } from './pages/ForcePasswordChangePage';
import { MenteeWaitingPage } from './pages/MenteeWaitingPage';
import { TasksPage } from './pages/TasksPage';
import { GroupPage } from './pages/GroupPage';
import { ProfilePage } from './pages/ProfilePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { GuidePage } from './pages/GuidePage';

export default function App() {
  return (
    <Routes>
      <Route path={PATHS.privacy} element={<PrivacyPage />} />
      <Route path={PATHS.guide} element={<GuidePage />} />

      <Route element={<GuestOnly />}>
        <Route path={PATHS.login} element={<LoginPage />} />
        <Route path={PATHS.register} element={<RegisterPage />} />
        <Route path={PATHS.resetPassword} element={<ResetPasswordPage />} />
      </Route>

      <Route element={<RequirePasswordChange />}>
        <Route path={PATHS.forcePassword} element={<ForcePasswordChangePage />} />
      </Route>

      <Route element={<RequirePendingMentee />}>
        <Route path={PATHS.waiting} element={<MenteeWaitingPage />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route index element={<TasksPage />} />
          <Route path={PATHS.profile} element={<ProfilePage />} />
          <Route element={<RequireRole role="mentor" />}>
            <Route path={PATHS.group} element={<GroupPage />} />
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
