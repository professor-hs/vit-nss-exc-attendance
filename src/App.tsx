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

import {
  loadAdminDashboard,
  loadAdminSettings,
  loadAuditLogs,
  loadImportRoster,
  loadManageEvents,
  loadReportsAnalytics,
  loadSemesters,
  loadStudentRecords,
  loadUploadAttendance,
} from '@/lib/routePreload';

// Route-level code splitting with preloader hooks so admin page switches are instant (0ms chunk wait)
const AdminDashboardPage = lazy(() =>
  loadAdminDashboard().then((m) => ({ default: m.AdminDashboardPage }))
);
const ManageEventsPage = lazy(() =>
  loadManageEvents().then((m) => ({ default: m.ManageEventsPage }))
);
const UploadAttendancePage = lazy(() =>
  loadUploadAttendance().then((m) => ({ default: m.UploadAttendancePage }))
);
const StudentRecordsPage = lazy(() =>
  loadStudentRecords().then((m) => ({ default: m.StudentRecordsPage }))
);
const ImportRosterPage = lazy(() =>
  loadImportRoster().then((m) => ({ default: m.ImportRosterPage }))
);
const SemestersPage = lazy(() =>
  loadSemesters().then((m) => ({ default: m.SemestersPage }))
);
const ReportsAnalyticsPage = lazy(() =>
  loadReportsAnalytics().then((m) => ({ default: m.ReportsAnalyticsPage }))
);
const AuditLogsPage = lazy(() =>
  loadAuditLogs().then((m) => ({ default: m.AuditLogsPage }))
);
const AdminSettingsPage = lazy(() =>
  loadAdminSettings().then((m) => ({ default: m.AdminSettingsPage }))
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
