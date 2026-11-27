import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import {
  RequireAdmin,
  RequireAuth,
  RequireVerifiedStudent,
} from '@/components/layout/ProtectedRoute';
import { AuthProvider } from '@/context/AuthContext';
import { AdminLoginPage } from '@/pages/AdminLoginPage';
import { LandingPage } from '@/pages/LandingPage';
import { PrivacyPolicyPage } from '@/pages/PrivacyPolicyPage';
import { StudentDashboardPage } from '@/pages/StudentDashboardPage';
import { TermsOfServicePage } from '@/pages/TermsOfServicePage';
import { VerifyStudentPage } from '@/pages/VerifyStudentPage';

// Route-level code splitting for Admin Portal modules
const AdminDashboardPage = lazy(() =>
  import('@/pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);
const ManageEventsPage = lazy(() =>
  import('@/pages/admin/ManageEventsPage').then((m) => ({ default: m.ManageEventsPage }))
);
const UploadAttendancePage = lazy(() =>
  import('@/pages/admin/UploadAttendancePage').then((m) => ({
    default: m.UploadAttendancePage,
  }))
);
const StudentRecordsPage = lazy(() =>
  import('@/pages/admin/StudentRecordsPage').then((m) => ({ default: m.StudentRecordsPage }))
);
const ImportRosterPage = lazy(() =>
  import('@/pages/admin/ImportRosterPage').then((m) => ({ default: m.ImportRosterPage }))
);
const SemestersPage = lazy(() =>
  import('@/pages/admin/SemestersPage').then((m) => ({ default: m.SemestersPage }))
);
const ReportsAnalyticsPage = lazy(() =>
  import('@/pages/admin/ReportsAnalyticsPage').then((m) => ({
    default: m.ReportsAnalyticsPage,
  }))
);
const AuditLogsPage = lazy(() =>
  import('@/pages/admin/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
);
const AdminSettingsPage = lazy(() =>
  import('@/pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage }))
);

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<LoadingScreen message="Loading portal…" />}>
          <Routes>
            {/* Public Pages */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/terms" element={<TermsOfServicePage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />

            {/* Student Registration Verification */}
            <Route
              path="/verify"
              element={
                <RequireAuth>
                  <VerifyStudentPage />
                </RequireAuth>
              }
            />

            {/* Verified Student Dashboard */}
            <Route
              path="/dashboard"
              element={
                <RequireVerifiedStudent>
                  <StudentDashboardPage />
                </RequireVerifiedStudent>
              }
            />

            {/* Protected NSS Admin Portal Routes with Role Permissions */}
            <Route
              path="/admin"
              element={
                <RequireAdmin permission="view_dashboard">
                  <AdminDashboardPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/admin/events"
              element={
                <RequireAdmin permission="view_dashboard">
                  <ManageEventsPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/admin/attendance-upload"
              element={
                <RequireAdmin permission="upload_attendance">
                  <UploadAttendancePage />
                </RequireAdmin>
              }
            />
            <Route
              path="/admin/students"
              element={
                <RequireAdmin permission="view_students">
                  <StudentRecordsPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/admin/roster"
              element={
                <RequireAdmin permission="import_roster">
                  <ImportRosterPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/admin/semesters"
              element={
                <RequireAdmin permission="manage_semesters">
                  <SemestersPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/admin/reports"
              element={
                <RequireAdmin permission="export_reports">
                  <ReportsAnalyticsPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/admin/audit-logs"
              element={
                <RequireAdmin permission="view_audit_logs">
                  <AuditLogsPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/admin/settings"
              element={
                <RequireAdmin permission="manage_settings">
                  <AdminSettingsPage />
                </RequireAdmin>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
