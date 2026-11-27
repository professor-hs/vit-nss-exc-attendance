export type AdminRole =
  | 'super_admin'
  | 'nss_admin'
  | 'faculty_coordinator'
  | 'attendance_manager'
  | 'read_only_admin';

export type AdminPermission =
  | 'view_dashboard'
  | 'manage_events'
  | 'upload_attendance'
  | 'view_students'
  | 'import_roster'
  | 'unlink_student'
  | 'manage_semesters'
  | 'export_reports'
  | 'view_audit_logs'
  | 'manage_settings';

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super Admin',
  nss_admin: 'NSS Admin',
  faculty_coordinator: 'Faculty Coordinator',
  attendance_manager: 'Attendance Manager',
  read_only_admin: 'Read-only Admin',
};

const ROLE_PERMISSIONS: Record<AdminRole, ReadonlySet<AdminPermission>> = {
  super_admin: new Set<AdminPermission>([
    'view_dashboard',
    'manage_events',
    'upload_attendance',
    'view_students',
    'import_roster',
    'unlink_student',
    'manage_semesters',
    'export_reports',
    'view_audit_logs',
    'manage_settings',
  ]),
  nss_admin: new Set<AdminPermission>([
    'view_dashboard',
    'manage_events',
    'upload_attendance',
    'view_students',
    'import_roster',
    'unlink_student',
    'manage_semesters',
    'export_reports',
    'view_audit_logs',
  ]),
  faculty_coordinator: new Set<AdminPermission>([
    'view_dashboard',
    'manage_events',
    'upload_attendance',
    'view_students',
    'export_reports',
    'view_audit_logs',
  ]),
  attendance_manager: new Set<AdminPermission>([
    'view_dashboard',
    'upload_attendance',
    'view_students',
  ]),
  read_only_admin: new Set<AdminPermission>([
    'view_dashboard',
    'view_students',
    'export_reports',
    'view_audit_logs',
  ]),
};

export function isValidAdminRole(value: string | undefined | null): value is AdminRole {
  return Boolean(value && value in ROLE_PERMISSIONS);
}

export function hasAdminPermission(
  role: AdminRole | null | undefined,
  permission: AdminPermission
): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}
