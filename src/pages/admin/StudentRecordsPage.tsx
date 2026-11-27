import React, { useCallback, useEffect, useState } from 'react';
import { hasAdminPermission } from '@shared/roles';
import type { AdminStudentRecord, FacultyRecord } from '@shared/types';
import {
  isValidVitRegistrationNumber,
  isValidVitStudentEmail,
  normalizeEmail,
  normalizeRegistrationNumber,
} from '@shared/validation';
import { StudentDetailModal } from '@/components/admin/StudentDetailModal';
import { AlertBanner } from '@/components/common/AlertBanner';
import { EmptyState } from '@/components/common/EmptyState';
import {
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconPlus,
  IconSearch,
} from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { Modal } from '@/components/common/Modal';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { formatCreditHours, triggerFileDownload } from '@/lib/format';

export function StudentRecordsPage() {
  const { policy, semesters, adminRole } = useAuth();

  const [faculties, setFaculties] = useState<FacultyRecord[]>([]);
  const [semesterId, setSemesterId] = useState(policy.activeSemesterId || 'fall_2026_27');
  const [facultyFilter, setFacultyFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [pctFilter, setPctFilter] = useState<'ALL' | '75+' | '50-74' | '<50' | '0'>('ALL');
  const [pageSize, setPageSize] = useState<25 | 50>(25);

  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState(0);

  const [students, setStudents] = useState<AdminStudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<AdminStudentRecord | null>(null);

  // Add Student Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newProgramme, setNewProgramme] = useState('');
  const [newRegNo, setNewRegNo] = useState('');
  const [newName, setNewName] = useState('');
  const [newDept, setNewDept] = useState(''); // School
  const [newEmail, setNewEmail] = useState('');
  const [newFacultyId, setNewFacultyId] = useState('faculty_1');
  const [savingStudent, setSavingStudent] = useState(false);

  // Remove Student Modal state
  const [pendingRemoveRegNo, setPendingRemoveRegNo] = useState<string | null>(null);
  const [removeAttendanceToo, setRemoveAttendanceToo] = useState(false);
  const [removing, setRemoving] = useState(false);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const currentPage = cursorStack.length;
  const canExport = hasAdminPermission(adminRole, 'export_reports');
  const canManageRoster = hasAdminPermission(adminRole, 'import_roster');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setCursorStack([undefined]);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadFaculties = useCallback(async () => {
    try {
      const res = await api.listFaculties();
      setFaculties(res.faculties ?? []);
      if (res.faculties?.length) {
        setNewFacultyId((prev) =>
          res.faculties.some((f) => f.facultyId === prev) ? prev : res.faculties[0].facultyId
        );
      }
    } catch {
      // Non-fatal if faculties fail independently
    }
  }, []);

  useEffect(() => {
    void loadFaculties();
  }, [loadFaculties]);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getStudentRecords({
        semesterId,
        facultyId: facultyFilter !== 'all' ? facultyFilter : undefined,
        search: debouncedSearch || undefined,
        pctFilter,
        pageSize,
        cursor: currentCursor,
      });
      setStudents(res.items);
      setTotalCount(res.totalCount);
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load student records.');
    } finally {
      setLoading(false);
    }
  }, [semesterId, facultyFilter, debouncedSearch, pctFilter, pageSize, currentCursor]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const handleExportExcel = async () => {
    setExporting(true);
    setError(null);
    try {
      const { blob, filename } = await api.downloadExcelExport({
        type: 'student-wise',
        semesterId,
        facultyId: facultyFilter !== 'all' ? facultyFilter : undefined,
      });
      triggerFileDownload(blob, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export student records.');
    } finally {
      setExporting(false);
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const regNo = normalizeRegistrationNumber(newRegNo);
    const email = normalizeEmail(newEmail);

    if (!isValidVitRegistrationNumber(regNo)) {
      setError('Invalid VIT Register No format (e.g., 23MID0283).');
      return;
    }
    if (email && !isValidVitStudentEmail(email)) {
      setError('If entered, email must end with @vitstudent.ac.in.');
      return;
    }

    setSavingStudent(true);
    setError(null);
    try {
      const res = await api.commitRosterImport({
        facultyId: newFacultyId || undefined,
        entries: [
          {
            programme: newProgramme.trim(),
            registrationNumber: regNo,
            studentName: newName.trim(),
            department: newDept.trim(),
            email: email || undefined,
          },
        ],
        allowOverwriteLinked: false,
      });

      if (res.rejectedCount > 0 && res.importedCount === 0) {
        setError(res.rejected[0]?.message || 'Could not add student.');
      } else {
        setStatusMessage(res.message);
        setAddModalOpen(false);
        setNewProgramme('');
        setNewRegNo('');
        setNewName('');
        setNewDept('');
        setNewEmail('');
        setCursorStack([undefined]);
        await Promise.all([loadRecords(), loadFaculties()]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add student.');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!pendingRemoveRegNo) return;
    setRemoving(true);
    setError(null);
    try {
      const res = await api.removeStudents({
        registrationNumber: pendingRemoveRegNo,
        removeAttendance: removeAttendanceToo,
      });
      setStatusMessage(res.message);
      setPendingRemoveRegNo(null);
      setRemoveAttendanceToo(false);
      setCursorStack([undefined]);
      await Promise.all([loadRecords(), loadFaculties()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove student.');
    } finally {
      setRemoving(false);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Student Records</h1>
            <p className="mt-1 text-sm text-subtle">
              Server-paginated student participation summaries ({totalCount.toLocaleString()}{' '}
              matching).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManageRoster && (
              <button
                type="button"
                onClick={() => {
                  if (facultyFilter !== 'all') setNewFacultyId(facultyFilter);
                  setAddModalOpen(true);
                }}
                className="btn-secondary"
              >
                <IconPlus className="h-4 w-4" />
                <span>Add Student</span>
              </button>
            )}
            {canExport && (
              <button
                type="button"
                onClick={() => void handleExportExcel()}
                disabled={exporting}
                className="btn-primary"
              >
                <IconDownload className="h-4 w-4" />
                <span>{exporting ? 'Exporting Excel…' : 'Export Excel (.xlsx)'}</span>
              </button>
            )}
          </div>
        </div>

        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}
        {statusMessage && (
          <AlertBanner
            variant="success"
            message={statusMessage}
            onDismiss={() => setStatusMessage(null)}
          />
        )}

        <div className="card-padded flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
            <input
              type="search"
              placeholder="Search prefix by reg no or VIT email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field py-2 pl-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by NSS Faculty"
              value={facultyFilter}
              onChange={(e) => {
                setFacultyFilter(e.target.value);
                setCursorStack([undefined]);
              }}
              className="input-field w-auto py-2 text-xs font-medium"
            >
              <option value="all">All Faculties ({faculties.length || 8})</option>
              {faculties.map((fac) => (
                <option key={fac.facultyId} value={fac.facultyId}>
                  {fac.facultyName} ({fac.studentCount ?? 0})
                </option>
              ))}
            </select>

            <select
              aria-label="Select semester"
              value={semesterId}
              onChange={(e) => {
                setSemesterId(e.target.value);
                setCursorStack([undefined]);
              }}
              className="input-field w-auto py-2 text-xs"
            >
              {semesters.map((sem) => (
                <option key={sem.semesterId} value={sem.semesterId}>
                  {sem.semesterName}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by attendance percentage"
              value={pctFilter}
              onChange={(e) => {
                setPctFilter(e.target.value as typeof pctFilter);
                setCursorStack([undefined]);
              }}
              className="input-field w-auto py-2 text-xs"
            >
              <option value="ALL">All Attendance %</option>
              <option value="75+">75% and above</option>
              <option value="50-74">50% – 74%</option>
              <option value="<50">Below 50%</option>
              <option value="0">0% Attendance</option>
            </select>

            <select
              aria-label="Page size"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value) as 25 | 50);
                setCursorStack([undefined]);
              }}
              className="input-field w-auto py-2 text-xs"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
            </select>
          </div>
        </div>

        <div className="card overflow-hidden">
          {loading ? (
            <LoadingScreen fullPage={false} message="Loading indexed student records…" />
          ) : students.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No matching student records"
                description={
                  totalCount === 0
                    ? 'Add students here or upload faculty Excel (.xlsx) lists in Faculties & Roster.'
                    : 'Adjust your search prefix, faculty filter, or attendance percentage filter.'
                }
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-line text-sm">
                  <thead className="bg-canvas text-left text-xs font-medium text-subtle">
                    <tr>
                      <th className="px-4 py-3">Register No</th>
                      <th className="px-4 py-3">Name, Programme &amp; School</th>
                      <th className="px-4 py-3">NSS Faculty</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Events</th>
                      <th className="px-4 py-3 text-right">EXC Hours</th>
                      <th className="px-4 py-3 text-right">Attendance %</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface">
                    {students.map((stu) => (
                      <tr
                        key={stu.registrationNumber}
                        className="cursor-pointer transition-colors hover:bg-canvas/60"
                        onClick={() => setSelectedStudent(stu)}
                      >
                        <td className="whitespace-nowrap px-4 py-3.5 font-mono font-semibold text-ink">
                          {stu.registrationNumber}
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-ink">{stu.studentName || '—'}</p>
                          <p className="text-xs text-muted">
                            {[stu.programme, stu.department].filter(Boolean).join(' · ') ||
                              stu.email ||
                              '—'}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-xs">
                          {stu.facultyName ? (
                            <span className="rounded-md border border-sage-border bg-sage px-2 py-0.5 font-medium text-forest-dark">
                              {stu.facultyName}
                            </span>
                          ) : (
                            <span className="text-subtle">Unassigned</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          {stu.isVerified ? (
                            <span className="rounded-md border border-sage-border bg-sage px-2 py-0.5 text-xs font-medium text-forest-dark">
                              Verified
                            </span>
                          ) : (
                            <span className="rounded-md border border-line bg-canvas px-2 py-0.5 text-xs font-medium text-subtle">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right text-muted">
                          {stu.eventsAttended} / {stu.eligibleEventsCount}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-semibold text-ink">
                          {formatCreditHours(stu.totalCreditHours)} hrs
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          <span
                            className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                              stu.attendancePercentage >= 75
                                ? 'bg-sage text-forest-dark'
                                : 'bg-canvas text-ink'
                            }`}
                          >
                            {stu.attendancePercentage}%
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudent(stu);
                              }}
                              className="rounded-md border border-line px-2.5 py-1 text-xs font-medium text-ink hover:bg-canvas"
                            >
                              View
                            </button>
                            {canManageRoster && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPendingRemoveRegNo(stu.registrationNumber);
                                }}
                                className="rounded-md border border-danger-border bg-danger-bg px-2.5 py-1 text-xs font-medium text-danger hover:opacity-90"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t border-line bg-surface px-5 py-3 text-xs text-muted">
                <span>
                  Page <strong className="text-ink">{currentPage}</strong> · Showing{' '}
                  {students.length} of{' '}
                  <strong className="text-ink">{totalCount.toLocaleString()}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCursorStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
                    }
                    disabled={currentPage <= 1}
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    <IconChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (nextCursor) setCursorStack((prev) => [...prev, nextCursor]);
                    }}
                    disabled={!hasMore || !nextCursor}
                    className="btn-secondary px-2.5 py-1.5 text-xs"
                  >
                    Next
                    <IconChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <StudentDetailModal
        student={selectedStudent}
        faculties={faculties}
        onClose={() => setSelectedStudent(null)}
        onUnlinked={() => {
          void loadRecords();
        }}
        onUpdated={() => {
          void Promise.all([loadRecords(), loadFaculties()]);
        }}
        onRequestRemove={(regNo) => setPendingRemoveRegNo(regNo)}
      />

      {/* Add Student Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => !savingStudent && setAddModalOpen(false)}
        title="Add Student to NSS Roster"
        subtitle="Add a student and assign their NSS faculty. The faculty name will display automatically on their attendance dashboard."
      >
        <form onSubmit={handleAddStudent} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="modalRegNo" className="label-text text-xs">
                Register No *
              </label>
              <input
                id="modalRegNo"
                type="text"
                placeholder="23MID0283"
                value={newRegNo}
                onChange={(e) => setNewRegNo(e.target.value.toUpperCase())}
                className="input-field py-2 font-mono text-xs uppercase"
                required
              />
            </div>
            <div>
              <label htmlFor="modalStudentName" className="label-text text-xs">
                Name *
              </label>
              <input
                id="modalStudentName"
                type="text"
                placeholder="Student Full Name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="input-field py-2 text-xs"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="modalStudentProg" className="label-text text-xs">
                Programme
              </label>
              <input
                id="modalStudentProg"
                type="text"
                placeholder="e.g., B.Tech - CSE"
                value={newProgramme}
                onChange={(e) => setNewProgramme(e.target.value)}
                className="input-field py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="modalStudentDept" className="label-text text-xs">
                School
              </label>
              <input
                id="modalStudentDept"
                type="text"
                placeholder="e.g., SCOPE"
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
                className="input-field py-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label htmlFor="modalStudentFaculty" className="label-text text-xs">
              Assigned NSS Faculty *
            </label>
            <select
              id="modalStudentFaculty"
              value={newFacultyId}
              onChange={(e) => setNewFacultyId(e.target.value)}
              className="input-field py-2 text-xs font-medium"
              required
            >
              {faculties.map((fac) => (
                <option key={fac.facultyId} value={fac.facultyId}>
                  {fac.unitName || `Unit ${fac.slotNumber}`} — {fac.facultyName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="modalStudentEmail" className="label-text text-xs">
              VIT Email (Optional — auto-linked on first sign-in)
            </label>
            <input
              id="modalStudentEmail"
              type="email"
              placeholder="student.name2023@vitstudent.ac.in"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="input-field py-2 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <button
              type="button"
              onClick={() => setAddModalOpen(false)}
              className="btn-secondary text-xs"
              disabled={savingStudent}
            >
              Cancel
            </button>
            <button type="submit" disabled={savingStudent} className="btn-primary text-xs">
              {savingStudent ? 'Adding…' : 'Add Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Remove Student Confirmation Modal */}
      <Modal
        open={Boolean(pendingRemoveRegNo)}
        onClose={() => {
          if (!removing) {
            setPendingRemoveRegNo(null);
            setRemoveAttendanceToo(false);
          }
        }}
        title={pendingRemoveRegNo ? `Remove ${pendingRemoveRegNo}?` : 'Remove Student'}
        subtitle="The student will be removed from the authorized NSS roster and unlinked from portal access."
      >
        <div className="space-y-4">
          <label className="flex items-start gap-2.5 rounded-lg border border-danger-border bg-danger-bg p-3 text-xs text-danger">
            <input
              type="checkbox"
              checked={removeAttendanceToo}
              onChange={(e) => setRemoveAttendanceToo(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-danger-border text-danger focus:ring-danger"
            />
            <span>
              <strong>Also delete attendance records:</strong> Permanently remove past event
              attendance entries for this student and adjust event attendance counts.
            </span>
          </label>

          <div className="flex justify-end gap-2 border-t border-line pt-4">
            <button
              type="button"
              onClick={() => {
                setPendingRemoveRegNo(null);
                setRemoveAttendanceToo(false);
              }}
              className="btn-secondary text-xs"
              disabled={removing}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirmRemove()}
              disabled={removing}
              className="rounded-lg bg-danger px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {removing ? 'Removing…' : 'Confirm Remove'}
            </button>
          </div>
        </div>
      </Modal>
    </AdminLayout>
  );
}
