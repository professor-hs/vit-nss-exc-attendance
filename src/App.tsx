import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import {
  RequireAdmin,
  RequireAuth,
  RequireVerifiedStudent,
} from '@/components/layout/ProtectedRoute';
import { AuthProvider } from '@/context/AuthContext';
import { LandingPage } from '@/pages/LandingPage';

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

// Route-level code splitting keeps the initial Home bundle lean and fast
const AboutUsPage = lazy(() =>
  import('@/pages/AboutUsPage').then((m) => ({ default: m.AboutUsPage }))
);
const ContactUsPage = lazy(() =>
  import('@/pages/ContactUsPage').then((m) => ({ default: m.ContactUsPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('@/pages/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const TermsOfServicePage = lazy(() =>
  import('@/pages/TermsOfServicePage').then((m) => ({ default: m.TermsOfServicePage }))
);
const DisclaimerPage = lazy(() =>
  import('@/pages/DisclaimerPage').then((m) => ({ default: m.DisclaimerPage }))
);
const AdminLoginPage = lazy(() =>
  import('@/pages/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage }))
);
const VerifyStudentPage = lazy(() =>
  import('@/pages/VerifyStudentPage').then((m) => ({ default: m.VerifyStudentPage }))
);
const StudentDashboardPage = lazy(() =>
  import('@/pages/StudentDashboardPage').then((m) => ({ default: m.StudentDashboardPage }))
);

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
            {/* Public Indexable Pages */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<Navigate to="/" replace />} />
            <Route path="/about" element={<AboutUsPage />} />
            <Route path="/contact" element={<ContactUsPage />} />
            <Route path="/privacy" element={<PrivacyPolicyPage />} />
            <Route path="/privacy-policy" element={<Navigate to="/privacy" replace />} />
            <Route path="/terms" element={<TermsOfServicePage />} />
            <Route path="/terms-and-conditions" element={<Navigate to="/terms" replace />} />
            <Route path="/disclaimer" element={<DisclaimerPage />} />

            {/* Administrator Authentication */}
            <Route path="/admin/login" element={<AdminLoginPage />} />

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
