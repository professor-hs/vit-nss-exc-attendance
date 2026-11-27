// Centralized dynamic route loaders so App.tsx and AdminLayout.tsx share zero circular imports

export const loadAdminDashboard = () => import('@/pages/admin/AdminDashboardPage');
export const loadManageEvents = () => import('@/pages/admin/ManageEventsPage');
export const loadUploadAttendance = () => import('@/pages/admin/UploadAttendancePage');
export const loadStudentRecords = () => import('@/pages/admin/StudentRecordsPage');
export const loadImportRoster = () => import('@/pages/admin/ImportRosterPage');
export const loadSemesters = () => import('@/pages/admin/SemestersPage');
export const loadReportsAnalytics = () => import('@/pages/admin/ReportsAnalyticsPage');
export const loadAuditLogs = () => import('@/pages/admin/AuditLogsPage');
export const loadAdminSettings = () => import('@/pages/admin/AdminSettingsPage');

const ROUTE_PRELOADERS: Record<string, () => Promise<unknown>> = {
  '/admin': loadAdminDashboard,
  '/admin/events': loadManageEvents,
  '/admin/attendance-upload': loadUploadAttendance,
  '/admin/students': loadStudentRecords,
  '/admin/roster': loadImportRoster,
  '/admin/semesters': loadSemesters,
  '/admin/reports': loadReportsAnalytics,
  '/admin/audit-logs': loadAuditLogs,
  '/admin/settings': loadAdminSettings,
};

export function preloadAdminRoute(path: string): void {
  const loader = ROUTE_PRELOADERS[path];
  if (loader) {
    void loader().catch(() => undefined);
  }
}

export function preloadCoreAdminRoutes(): void {
  Object.values(ROUTE_PRELOADERS).forEach((loader) => {
    void loader().catch(() => undefined);
  });
}
