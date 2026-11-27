import { useEffect, useState } from 'react';
import { hasAdminPermission } from '@shared/roles';
import type { AdminStudentRecord, AttendanceRecord, FacultyRecord } from '@shared/types';
import { AlertBanner } from '@/components/common/AlertBanner';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { Modal } from '@/components/common/Modal';
import { AttendanceStatusBadge } from '@/components/common/StatusBadge';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { formatCreditHours, formatEventDate } from '@/lib/format';

interface StudentDetailModalProps {
  student: AdminStudentRecord | null;
  faculties?: FacultyRecord[];
  onClose: () => void;
  onUnlinked: () => void;
  onUpdated?: () => void;
  onRequestRemove?: (registrationNumber: string) => void;
}

export function StudentDetailModal({
  student,
  faculties = [],
  onClose,
  onUnlinked,
  onUpdated,
  onRequestRemove,
}: StudentDetailModalProps) {
  const { adminRole } = useAuth();
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [presentCount, setPresentCount] = useState(0);
  const [absentCount, setAbsentCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [savingFaculty, setSavingFaculty] = useState(false);
  const [selectedFacultyId, setSelectedFacultyId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const canUnlink = hasAdminPermission(adminRole, 'unlink_student');
  const canManageRoster = hasAdminPermission(adminRole, 'import_roster');

  useEffect(() => {
    if (!student) return;
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    setSelectedFacultyId(student.facultyId || '');

    api
      .getStudentAttendance({
        registrationNumber: student.registrationNumber,
        semesterId: student.semesterId,
        pageSize: 50,
      })
      .then((res) => {
        setRecords(res.records);
        setPresentCount(res.presentCount ?? 0);
        setAbsentCount(res.absentCount ?? 0);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Failed to load student history.');
      })
      .finally(() => setLoading(false));
  }, [student]);

  const handleUnlink = async () => {
    if (!student) return;
    const confirmed = window.confirm(
      `Unlink the Google account associated with ${student.registrationNumber}? The student will have to re-verify on their next login.`
    );
    if (!confirmed) return;

    setUnlinking(true);
    setError(null);
    try {
      const res = await api.unlinkStudentAccount(student.registrationNumber);
      setSuccessMsg(res.message);
      onUnlinked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to unlink student account.');
    } finally {
      setUnlinking(false);
    }
  };

  const handleFacultyChange = async (newFacultyId: string) => {
    if (!student) return;
    setSelectedFacultyId(newFacultyId);
    setSavingFaculty(true);
    setError(null);
    try {
      const res = await api.updateStudentFaculty(
        student.registrationNumber,
        newFacultyId,
        student.semesterId
      );
      setSuccessMsg(res.message);
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update faculty assignment.');
    } finally {
      setSavingFaculty(false);
    }
  };

  return (
    <Modal
      open={Boolean(student)}
      onClose={onClose}
      title={
        student
          ? `${student.registrationNumber}${student.studentName ? ` · ${student.studentName}` : ''}`
          : 'Student Record'
      }
      subtitle={
        student
          ? [student.email, student.facultyName, student.department, student.academicYear]
              .filter(Boolean)
              .join(' · ')
          : undefined
      }
      size="lg"
    >
      {student && (
        <div className="space-y-5">
          {error && <AlertBanner variant="error" message={error} />}
          {successMsg && <AlertBanner variant="success" message={successMsg} />}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-line bg-canvas p-3.5">
              <p className="text-xs text-subtle">Total EXC Credit Hours</p>
              <p className="mt-1 text-xl font-semibold text-forest">
                {formatCreditHours(student.totalCreditHours)} hrs
              </p>
            </div>
            <div className="rounded-lg border border-line bg-canvas p-3.5">
              <p className="text-xs text-subtle">Events Attended</p>
              <p className="mt-1 text-xl font-semibold text-ink">
                {student.eventsAttended}{' '}
                <span className="text-xs font-normal text-subtle">
                  / {student.eligibleEventsCount}
                </span>
              </p>
            </div>
            <div className="rounded-lg border border-line bg-canvas p-3.5">
              <p className="text-xs text-subtle">NSS Faculty</p>
              <p className="mt-1 truncate text-base font-semibold text-ink">
                {student.facultyName || 'Unassigned'}
              </p>
            </div>
          </div>

          {/* Assigned NSS Faculty Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-canvas/60 px-4 py-3 text-xs">
            <div>
              <span className="text-subtle">Assigned NSS Faculty: </span>
              <span className="font-semibold text-forest-dark">
                {student.facultyName || 'Unassigned'}
              </span>
            </div>
            {canManageRoster && faculties.length > 0 && (
              <div className="flex items-center gap-2">
                <label htmlFor="modalFacultySelect" className="text-subtle">
                  Change:
                </label>
                <select
                  id="modalFacultySelect"
                  value={selectedFacultyId}
                  disabled={savingFaculty}
                  onChange={(e) => void handleFacultyChange(e.target.value)}
                  className="rounded-md border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink focus:border-forest focus:outline-none disabled:opacity-50"
                >
                  <option value="">Unassigned</option>
                  {faculties.map((fac) => (
                    <option key={fac.facultyId} value={fac.facultyId}>
                      {fac.facultyName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Identity Status & Admin Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-4 py-3 text-xs">
            <div>
              <span className="text-subtle">Identity Link Status: </span>
              {student.isVerified ? (
                <span className="font-semibold text-forest">
                  Verified &amp; Linked to Google Account
                </span>
              ) : (
                <span className="font-medium text-warning">Pending First Student Sign-In</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {student.isVerified && canUnlink && (
                <button
                  type="button"
                  onClick={() => void handleUnlink()}
                  disabled={unlinking}
                  className="rounded-md border border-warning-border bg-warning-bg px-2.5 py-1 text-xs font-medium text-warning hover:opacity-90 disabled:opacity-50"
                >
                  {unlinking ? 'Unlinking…' : 'Unlink Account'}
                </button>
              )}
              {canManageRoster && onRequestRemove && (
                <button
                  type="button"
                  onClick={() => {
                    const regNo = student.registrationNumber;
                    onClose();
                    onRequestRemove(regNo);
                  }}
                  className="rounded-md border border-danger-border bg-danger-bg px-2.5 py-1 text-xs font-medium text-danger hover:opacity-90"
                >
                  Remove Student
                </button>
              )}
            </div>
          </div>

          <div>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">NSS Events Attendance History</h3>
              {!loading && records.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded-md border border-sage-border bg-sage px-2 py-0.5 font-medium text-forest-dark">
                    {presentCount} Present
                  </span>
                  <span className="rounded-md border border-danger-border bg-danger-bg px-2 py-0.5 font-medium text-danger">
                    {absentCount} Absent
                  </span>
                </div>
              )}
            </div>

            {loading ? (
              <LoadingScreen fullPage={false} message="Loading attendance history…" />
            ) : records.length === 0 ? (
              <div className="rounded-lg border border-dashed border-line p-8 text-center text-sm text-subtle">
                No published NSS events or attendance records for this student in this semester yet.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="min-w-full divide-y divide-line text-sm">
                  <thead className="bg-canvas text-left text-xs font-medium text-subtle">
                    <tr>
                      <th className="px-4 py-2.5">S.No</th>
                      <th className="px-4 py-2.5">Event Name</th>
                      <th className="px-4 py-2.5">Date</th>
                      <th className="px-4 py-2.5 text-right">Credit Hours</th>
                      <th className="px-4 py-2.5 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface">
                    {records.map((rec, idx) => {
                      const isAbsent = rec.attendanceStatus === 'Absent';
                      return (
                        <tr key={rec.attendanceId} className={isAbsent ? 'bg-canvas/40' : undefined}>
                          <td className="px-4 py-2.5 font-mono text-xs text-subtle">{idx + 1}</td>
                          <td className="px-4 py-2.5 font-medium text-ink">
                            {rec.eventNameSnapshot}
                          </td>
                          <td className="px-4 py-2.5 text-muted">
                            {formatEventDate(rec.eventDateSnapshot)}
                          </td>
                          <td
                            className={`px-4 py-2.5 text-right font-medium ${
                              isAbsent ? 'text-subtle' : 'text-ink'
                            }`}
                          >
                            {isAbsent ? '0' : formatCreditHours(rec.creditHoursSnapshot)}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <AttendanceStatusBadge status={rec.attendanceStatus} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
