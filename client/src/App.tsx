import { Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './layouts/AppLayout';
import { PATHS } from './routes/paths';
import { GuestOnly, RequireAuth, ToSignIn } from './routes/guards';
import { WelcomePage } from './pages/WelcomePage';
import { TasksPage } from './pages/TasksPage';
import { GroupPage } from './pages/GroupPage';
import { JoinPage } from './pages/JoinPage';
import { ProfilePage } from './pages/ProfilePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { TermsPage } from './pages/TermsPage';
import { GuidePage } from './pages/GuidePage';

export default function App() {
  return (
    <Routes>
      <Route path={PATHS.privacy} element={<PrivacyPage />} />
      <Route path={PATHS.terms} element={<TermsPage />} />
      <Route path={PATHS.guide} element={<GuidePage />} />

      <Route element={<GuestOnly />}>
        <Route path={PATHS.login} element={<WelcomePage />} />
      </Route>

      {/* Pages of the old password sign-in: links and bookmarks to them must keep working */}
      <Route path="/register" element={<ToSignIn />} />
      <Route path="/reset-password" element={<ToSignIn />} />
      <Route path="/change-password" element={<Navigate to={PATHS.home} replace />} />

      <Route element={<RequireAuth />}>
        <Route path={PATHS.join} element={<JoinPage />} />
        {/* The old page for mentees without a mentor: links to it must keep working */}
        <Route path="/waiting" element={<Navigate to={PATHS.group} replace />} />
        <Route element={<AppLayout />}>
          <Route index element={<TasksPage />} />
          <Route path={PATHS.profile} element={<ProfilePage />} />
          <Route path={PATHS.group} element={<GroupPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
