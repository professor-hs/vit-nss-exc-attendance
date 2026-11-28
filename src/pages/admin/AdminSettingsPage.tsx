import React, { useCallback, useEffect, useState } from 'react';
import {
  ADMIN_ROLE_DESCRIPTIONS,
  ADMIN_ROLE_LABELS,
  hasEditAccess,
  type AdminRole,
} from '@shared/roles';
import {
  DEFAULT_ATTENDANCE_POLICY,
  type AdminAccessEntry,
  type AttendancePolicyConfig,
  type AttendancePolicyMode,
  type EventStatus,
  type SemesterRecord,
} from '@shared/types';
import { EVENT_STATUSES } from '@shared/validation';
import { AlertBanner } from '@/components/common/AlertBanner';
import { IconPlus, IconRefresh } from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';

const ASSIGNABLE_ROLES: AdminRole[] = [
  'super_admin',
  'editor',
  'faculty_coordinator',
  'attendance_manager',
  'read_only_admin',
];

export function AdminSettingsPage() {
  const { refreshSession } = useAuth();

  const [policy, setPolicy] = useState<AttendancePolicyConfig>(DEFAULT_ATTENDANCE_POLICY);
  const [semesters, setSemesters] = useState<SemesterRecord[]>([]);
  const [adminAccess, setAdminAccess] = useState<AdminAccessEntry[]>([]);
  const [securityInfo, setSecurityInfo] = useState<{
    adminEmail: string;
    allowlistCount: number;
    authMode: string;
  } | null>(null);

  // Add / manage access state
  const [newEmail, setNewEmail] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('editor');
  const [savingAccess, setSavingAccess] = useState(false);
  const [updatingEmail, setUpdatingEmail] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [clearingLogins, setClearingLogins] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminSettings({ pageSize: 10 });
      setPolicy(res.policy);
      setSemesters(res.semesters);
      setAdminAccess(res.adminAccess ?? []);
      setSecurityInfo(res.securityInfo);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleAddAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedEmail = newEmail.trim().toLowerCase();
    if (!cleanedEmail) return;

    setSavingAccess(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await api.saveAdminAccess({
        email: cleanedEmail,
        displayName: newDisplayName.trim(),
        adminRole: newRole,
      });
      setAdminAccess(res.adminAccess);
      setSecurityInfo((prev) =>
        prev ? { ...prev, allowlistCount: res.adminAccess.length } : prev
      );
      setNewEmail('');
      setNewDisplayName('');
      setNewRole('editor');
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to grant access.');
    } finally {
      setSavingAccess(false);
    }
  };

  const handleRoleChange = async (entry: AdminAccessEntry, nextRole: AdminRole) => {
    if (entry.adminRole === nextRole) return;
    setUpdatingEmail(entry.email);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.saveAdminAccess({
        email: entry.email,
        displayName: entry.displayName,
        adminRole: nextRole,
      });
      setAdminAccess(res.adminAccess);
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update access role.');
    } finally {
      setUpdatingEmail(null);
    }
  };

  const handleRemoveAccess = async (entry: AdminAccessEntry) => {
    const confirmed = window.confirm(
      `Remove administrator/editor access for ${entry.email}? They will immediately lose access to the Admin Portal.`
    );
    if (!confirmed) return;

    setUpdatingEmail(entry.email);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.removeAdminAccess(entry.email);
      setAdminAccess(res.adminAccess);
      setSecurityInfo((prev) =>
        prev ? { ...prev, allowlistCount: res.adminAccess.length } : prev
      );
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove access.');
    } finally {
      setUpdatingEmail(null);
    }
  };

  const toggleStatus = (status: EventStatus) => {
    setPolicy((prev) => {
      const exists = prev.eligibleStatuses.includes(status);
      const next = exists
        ? prev.eligibleStatuses.filter((s) => s !== status)
        : [...prev.eligibleStatuses, status];
      return { ...prev, eligibleStatuses: next };
    });
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (policy.eligibleStatuses.length === 0) {
      setError('Select at least one eligible event status.');
      return;
    }

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      const res = await api.updateAttendancePolicy(policy);
      setPolicy(res.policy);
      setSuccess(res.message);
      await refreshSession();
      await loadSettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save attendance policy.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecalculate = async () => {
    setRecalculating(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.recalculateSemesterSummaries(policy.activeSemesterId);
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to recalculate summaries.');
    } finally {
      setRecalculating(false);
    }
  };

  const handleClearStudentLogins = async () => {
    const confirmed = window.confirm(
      'Delete all saved student login accounts and email links? All student roster entries, faculties, events, attendance records, and admin accounts will remain 100% intact.'
    );
    if (!confirmed) return;

    setClearingLogins(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.clearAllStudentLogins();
      setSuccess(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear student login details.');
    } finally {
      setClearingLogins(false);
    }
  };

  const currentAdminEmail = (securityInfo?.adminEmail ?? '').trim().toLowerCase();

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Settings</h1>
          <p className="mt-1 text-sm text-subtle">
            Manage Admin &amp; Editor access permissions, active semester defaults, and server
            summary reconciliation.
          </p>
        </div>

        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}
        {success && (
          <AlertBanner variant="success" message={success} onDismiss={() => setSuccess(null)} />
        )}

        {loading && semesters.length === 0 ? (
          <LoadingScreen fullPage={false} message="Loading system settings…" />
        ) : (
          <div className="space-y-6">
            {/* Section 1: Access Control (Add / Edit / Remove Admins, Editors & Edit Access) */}
            <section className="card overflow-hidden" aria-label="Admin and Editor Access Control">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-6 py-4">
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    Admin &amp; Editor Access Control
                  </h2>
                  <p className="mt-0.5 text-xs text-subtle">
                    Add or remove Admins, Editors, and Edit Access permissions. Changes are
                    enforced immediately on the server without redeploying.
                  </p>
                </div>
                <span className="rounded-md border border-sage-border bg-sage px-2.5 py-1 text-xs font-semibold text-forest-dark">
                  {adminAccess.length} Active {adminAccess.length === 1 ? 'Account' : 'Accounts'}
                </span>
              </div>

              {/* Add New Admin / Editor Form */}
              <form
                onSubmit={handleAddAccess}
                className="border-b border-line bg-canvas/60 px-6 py-4"
              >
                <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-end">
                  <div className="md:col-span-4">
                    <label htmlFor="accessEmailInput" className="label-text text-xs">
                      Email Address <span className="text-danger">*</span>
                    </label>
                    <input
                      id="accessEmailInput"
                      type="email"
                      placeholder="coordinator@institution.edu"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      className="input-field py-2 text-xs"
                      required
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label htmlFor="accessNameInput" className="label-text text-xs">
                      Name / Label (Optional)
                    </label>
                    <input
                      id="accessNameInput"
                      type="text"
                      placeholder="e.g., NSS Coordinator"
                      value={newDisplayName}
                      onChange={(e) => setNewDisplayName(e.target.value)}
                      className="input-field py-2 text-xs"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label htmlFor="accessRoleSelect" className="label-text text-xs">
                      Role &amp; Edit Access
                    </label>
                    <select
                      id="accessRoleSelect"
                      value={newRole}
                      onChange={(e) => setNewRole(e.target.value as AdminRole)}
                      className="input-field py-2 text-xs font-medium"
                    >
                      {ASSIGNABLE_ROLES.map((roleKey) => (
                        <option key={roleKey} value={roleKey}>
                          {ADMIN_ROLE_LABELS[roleKey]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <button
                      type="submit"
                      disabled={savingAccess}
                      className="btn-primary w-full py-2 text-xs"
                    >
                      <IconPlus className="h-3.5 w-3.5" />
                      <span>{savingAccess ? 'Adding…' : 'Add Access'}</span>
                    </button>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-subtle">
                  {ADMIN_ROLE_DESCRIPTIONS[newRole]}
                </p>
              </form>

              {/* Active Access Table */}
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-line text-xs">
                  <thead className="bg-canvas text-left font-medium text-subtle">
                    <tr>
                      <th className="px-6 py-3">Account</th>
                      <th className="px-4 py-3">Edit Access</th>
                      <th className="px-4 py-3">Assigned Role</th>
                      <th className="px-6 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface">
                    {adminAccess.map((entry) => {
                      const isSelf = entry.email === currentAdminEmail;
                      const isBusy = updatingEmail === entry.email;
                      const editable = hasEditAccess(entry.adminRole);
                      const roleOptions = ASSIGNABLE_ROLES.includes(entry.adminRole)
                        ? ASSIGNABLE_ROLES
                        : [entry.adminRole, ...ASSIGNABLE_ROLES];

                      return (
                        <tr key={entry.email} className="hover:bg-canvas/50">
                          <td className="px-6 py-3.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-semibold text-ink">
                                {entry.email}
                              </span>
                              {isSelf && (
                                <span className="rounded bg-sage px-1.5 py-0.5 text-[10px] font-semibold text-forest-dark">
                                  You
                                </span>
                              )}
                            </div>
                            {entry.displayName && (
                              <p className="mt-0.5 text-[11px] text-muted">{entry.displayName}</p>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5">
                            {entry.adminRole === 'super_admin' ? (
                              <span className="inline-flex items-center rounded-md border border-sage-border bg-sage px-2 py-0.5 font-medium text-forest-dark">
                                Full Admin
                              </span>
                            ) : editable ? (
                              <span className="inline-flex items-center rounded-md border border-sage-border bg-sage px-2 py-0.5 font-medium text-forest-dark">
                                Edit Enabled
                              </span>
                            ) : (
                              <span className="inline-flex items-center rounded-md border border-line bg-canvas px-2 py-0.5 font-medium text-muted">
                                Read-Only
                              </span>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5">
                            <select
                              aria-label={`Change role for ${entry.email}`}
                              value={entry.adminRole}
                              disabled={isSelf || isBusy}
                              onChange={(e) =>
                                void handleRoleChange(entry, e.target.value as AdminRole)
                              }
                              className="rounded-md border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-ink focus:border-forest focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                            >
                              {roleOptions.map((roleKey) => (
                                <option key={roleKey} value={roleKey}>
                                  {ADMIN_ROLE_LABELS[roleKey]}
                                </option>
                              ))}
                            </select>
                          </td>

                          <td className="whitespace-nowrap px-6 py-3.5 text-right">
                            {isSelf ? (
                              <span className="text-[11px] text-subtle">Current session</span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                {editable ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleRoleChange(entry, 'read_only_admin')
                                    }
                                    className="rounded-md border border-line bg-canvas px-2.5 py-1 text-[11px] font-medium text-muted hover:bg-surface hover:text-ink disabled:opacity-50"
                                    title="Switch to Read-Only (remove edit access)"
                                  >
                                    Remove Edit
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleRoleChange(entry, 'editor')}
                                    className="rounded-md border border-sage-border bg-sage px-2.5 py-1 text-[11px] font-medium text-forest-dark hover:opacity-90 disabled:opacity-50"
                                    title="Grant Editor edit access"
                                  >
                                    Grant Edit
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleRemoveAccess(entry)}
                                  className="rounded-md border border-danger-border bg-danger-bg px-2.5 py-1 text-[11px] font-medium text-danger hover:opacity-90 disabled:opacity-50"
                                >
                                  {isBusy ? 'Saving…' : 'Remove'}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 2: Attendance Policy & Role Reference */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <form onSubmit={handleSavePolicy} className="card-padded space-y-4 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-ink">Semester &amp; Policy Defaults</h2>
                  <button
                    type="button"
                    disabled={recalculating}
                    onClick={() => void handleRecalculate()}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    <IconRefresh className="h-3.5 w-3.5" />
                    {recalculating ? 'Recalculating…' : 'Reconcile Summaries'}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="activeSemesterSelect" className="label-text">
                      Active Semester
                    </label>
                    <select
                      id="activeSemesterSelect"
                      className="input-field"
                      value={policy.activeSemesterId}
                      onChange={(e) => {
                        const chosen = semesters.find((s) => s.semesterId === e.target.value);
                        setPolicy((p) => ({
                          ...p,
                          activeSemesterId: e.target.value,
                          activeSemester: chosen?.semesterName ?? p.activeSemester,
                        }));
                      }}
                    >
                      {semesters.map((s) => (
                        <option key={s.semesterId} value={s.semesterId}>
                          {s.semesterName} ({s.semesterId})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="calcMode" className="label-text">
                      Calculation Mode
                    </label>
                    <select
                      id="calcMode"
                      className="input-field"
                      value={policy.calculationMode}
                      onChange={(e) =>
                        setPolicy((p) => ({
                          ...p,
                          calculationMode: e.target.value as AttendancePolicyMode,
                        }))
                      }
                    >
                      <option value="credit_hours">Direct EXC Credit Hours Sum</option>
                      <option value="event_count">Event Count</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="targetHours" className="label-text">
                      Reference EXC Credit Hours
                    </label>
                    <input
                      id="targetHours"
                      type="number"
                      min="1"
                      max="500"
                      className="input-field"
                      value={policy.targetCreditHours}
                      onChange={(e) =>
                        setPolicy((p) => ({
                          ...p,
                          targetCreditHours: Number(e.target.value),
                        }))
                      }
                    />
                  </div>
                  <div>
                    <p className="label-text">Eligible Event Statuses</p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {EVENT_STATUSES.map((status) => (
                        <label
                          key={status}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs font-medium text-ink"
                        >
                          <input
                            type="checkbox"
                            checked={policy.eligibleStatuses.includes(status)}
                            onChange={() => toggleStatus(status)}
                            className="h-3.5 w-3.5 rounded border-line text-forest focus:ring-forest"
                          />
                          {status}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end border-t border-line pt-4">
                  <button type="submit" disabled={saving} className="btn-primary">
                    {saving ? 'Saving & Recalculating…' : 'Save Policy Settings'}
                  </button>
                </div>
              </form>

              <div className="card-padded space-y-4 lg:col-span-5">
                <h2 className="text-base font-semibold text-ink">Access Level Reference</h2>

                {securityInfo && (
                  <dl className="space-y-2 rounded-lg border border-line bg-canvas p-4 text-xs">
                    <div>
                      <dt className="text-subtle">Signed-In Admin</dt>
                      <dd className="mt-0.5 font-mono font-semibold text-ink">
                        {securityInfo.adminEmail}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-subtle">Verification Layer</dt>
                      <dd className="mt-0.5 font-medium text-forest">{securityInfo.authMode}</dd>
                    </div>
                  </dl>
                )}

                <ul className="space-y-2 text-xs text-subtle">
                  {ASSIGNABLE_ROLES.map((roleKey) => (
                    <li key={roleKey}>
                      <strong className="text-ink">{ADMIN_ROLE_LABELS[roleKey]}:</strong>{' '}
                      {ADMIN_ROLE_DESCRIPTIONS[roleKey]}
                    </li>
                  ))}
                </ul>

                <div className="border-t border-line pt-4">
                  <h3 className="text-xs font-semibold text-ink">Student Login Reset</h3>
                  <p className="mt-1 text-xs leading-relaxed text-subtle">
                    Delete all stored student login accounts and email-to-register-number links.
                    Student roster, faculties, events, attendance records, and admin accounts are
                    not affected.
                  </p>
                  <button
                    type="button"
                    disabled={clearingLogins}
                    onClick={() => void handleClearStudentLogins()}
                    className="mt-3 rounded-lg border border-danger-border bg-danger-bg px-3.5 py-2 text-xs font-medium text-danger hover:opacity-90 disabled:opacity-50"
                  >
                    {clearingLogins
                      ? 'Deleting Student Logins…'
                      : 'Delete All Student Login Details'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
