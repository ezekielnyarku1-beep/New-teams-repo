import { Navigate, Route, Routes } from 'react-router'
import GuestOnly from './components/GuestOnly.jsx'
import RequireAdmin from './components/RequireAdmin.jsx'
import RequirePermission, { GoHome } from './components/RequirePermission.jsx'
import RequireSession from './components/RequireSession.jsx'
import Shell from './components/Shell.jsx'
import { signInWithGoogle } from './lib/auth.js'
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage.jsx'
import LoginPage from './pages/auth/LoginPage.jsx'
import ResetPasswordPage from './pages/auth/ResetPasswordPage.jsx'
import VerifyEmailPage from './pages/auth/VerifyEmailPage.jsx'
import SignUpPage from './pages/auth/SignUpPage.jsx'
import CyclePage from './pages/CyclePage.jsx'
import IssuePage from './pages/IssuePage.jsx'
import MyIssuesPage from './pages/MyIssuesPage.jsx'
import OverviewPage from './pages/OverviewPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import ProjectPage from './pages/ProjectPage.jsx'
import ProjectsPage from './pages/ProjectsPage.jsx'
import TeamCyclesPage from './pages/TeamCyclesPage.jsx'
import TeamIssuesPage from './pages/TeamIssuesPage.jsx'
import MomentumPage from './pages/MomentumPage.jsx'
import PersonPage from './pages/PersonPage.jsx'
import AuditLogPage from './pages/settings/AuditLogPage.jsx'
import LabelsSettingsPage from './pages/settings/LabelsSettingsPage.jsx'
import ProjectsSettingsPage from './pages/settings/ProjectsSettingsPage.jsx'
import PersonalSettingsPage from './pages/settings/PersonalSettingsPage.jsx'
import RolesSettingsPage from './pages/settings/RolesSettingsPage.jsx'
import SettingsLayout from './pages/settings/SettingsLayout.jsx'
import TeamsSettingsPage from './pages/settings/TeamsSettingsPage.jsx'
import UsersSettingsPage from './pages/settings/UsersSettingsPage.jsx'
import WorkspaceSettingsPage from './pages/settings/WorkspaceSettingsPage.jsx'

export default function App() {
  return (
    <Routes>
      <Route element={<GuestOnly />}>
        <Route path="login" element={<LoginPage onGoogle={signInWithGoogle} />} />
        <Route path="signup" element={<SignUpPage onGoogle={signInWithGoogle} />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
      </Route>
      <Route path="reset-password" element={<ResetPasswordPage />} />
      <Route path="verify-email" element={<VerifyEmailPage />} />
      <Route element={<RequireSession />}>
        <Route element={<Shell />}>
          {/* Each page opens only if the person's role allows it; "/" goes to the first page they can open. */}
          <Route index element={<GoHome />} />
          <Route element={<RequirePermission page="overview" />}>
            <Route path="overview" element={<OverviewPage />} />
          </Route>
          <Route element={<RequirePermission page="issues" />}>
            <Route path="my-issues" element={<MyIssuesPage />} />
            <Route path="team/:teamKey" element={<TeamIssuesPage />} />
            <Route path="team/:teamKey/cycles" element={<TeamCyclesPage />} />
            <Route path="team/:teamKey/cycles/:cycleNumber" element={<CyclePage />} />
          </Route>
          <Route element={<RequirePermission page="projects" />}>
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="projects/:projectId" element={<ProjectPage />} />
          </Route>
          {/* Overview and Projects link to issues too, so one issue opens for anyone who can see work. */}
          <Route element={<RequirePermission page="work" />}>
            <Route path="issue/:identifier" element={<IssuePage />} />
          </Route>
          <Route element={<RequirePermission page="momentum" />}>
            <Route path="momentum" element={<MomentumPage />} />
          </Route>
          <Route element={<RequirePermission page="people" />}>
            <Route path="people/:userId" element={<PersonPage />} />
          </Route>
          <Route path="settings" element={<SettingsLayout />}>
            <Route index element={<Navigate to="personal" replace />} />
            <Route path="personal" element={<PersonalSettingsPage />} />
            <Route element={<RequirePermission page="audit" />}>
              <Route path="audit" element={<AuditLogPage />} />
            </Route>
            <Route element={<RequireAdmin />}>
              <Route path="workspace" element={<WorkspaceSettingsPage />} />
              <Route path="users" element={<UsersSettingsPage />} />
              <Route path="roles" element={<RolesSettingsPage />} />
              <Route path="teams" element={<TeamsSettingsPage />} />
              <Route path="projects" element={<ProjectsSettingsPage />} />
              <Route path="labels" element={<LabelsSettingsPage />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  )
}
