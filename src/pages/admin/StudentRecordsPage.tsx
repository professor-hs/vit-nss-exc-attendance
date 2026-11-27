import { useCallback, useEffect, useState } from 'react';
import { hasAdminPermission } from '@shared/roles';
import type { AdminStudentRecord } from '@shared/types';
import { StudentDetailModal } from '@/components/admin/StudentDetailModal';
import { AlertBanner } from '@/components/common/AlertBanner';
import { EmptyState } from '@/components/common/EmptyState';
import {
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconSearch,
} from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { formatCreditHours, triggerFileDownload } from '@/lib/format';

export function StudentRecordsPage() {
  const { policy, semesters, adminRole } = useAuth();

  const [semesterId, setSemesterId] = useState(policy.activeSemesterId || 'fall_2026_27');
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
  const [selectedStudent, setSelectedStudent] = useState<AdminStudentRecord | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const currentPage = cursorStack.length;
  const canExport = hasAdminPermission(adminRole, 'export_reports');

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
      setCursorStack([undefined]);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getStudentRecords({
        semesterId,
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
  }, [semesterId, debouncedSearch, pctFilter, pageSize, currentCursor]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  const handleExportCsv = async () => {
    setExporting(true);
    setError(null);
    try {
      const { blob, filename } = await api.downloadCsvExport({
        type: 'student-wise',
        semesterId,
      });
      triggerFileDownload(blob, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to export student records.');
    } finally {
      setExporting(false);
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
          {canExport && (
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              disabled={exporting}
              className="btn-primary"
            >
              <IconDownload className="h-4 w-4" />
              <span>{exporting ? 'Exporting CSV…' : 'Export CSV'}</span>
            </button>
          )}
        </div>

        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}

        <div className="card-padded flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-md">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
            <input
              type="search"
              placeholder="Search prefix by registration number or VIT email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field py-2 pl-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
                    ? 'Import students through Student Roster Import to populate student records.'
                    : 'Adjust your search prefix or attendance percentage filter.'
                }
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-line text-sm">
                  <thead className="bg-canvas text-left text-xs font-medium text-subtle">
                    <tr>
                      <th className="px-5 py-3">Reg No</th>
                      <th className="px-5 py-3">Student &amp; Email</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Events</th>
                      <th className="px-5 py-3 text-right">EXC Hours</th>
                      <th className="px-5 py-3 text-right">Attendance %</th>
                      <th className="px-5 py-3 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface">
                    {students.map((stu) => (
                      <tr
                        key={stu.registrationNumber}
                        className="cursor-pointer transition-colors hover:bg-canvas/60"
                        onClick={() => setSelectedStudent(stu)}
                      >
                        <td className="whitespace-nowrap px-5 py-3.5 font-mono font-semibold text-ink">
                          {stu.registrationNumber}
                        </td>
                        <td className="px-5 py-3.5">
                          {stu.studentName && (
                            <p className="font-medium text-ink">{stu.studentName}</p>
                          )}
                          <p className="text-xs text-muted">{stu.email}</p>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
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
                        <td className="whitespace-nowrap px-5 py-3.5 text-right text-muted">
                          {stu.eventsAttended} / {stu.eligibleEventsCount}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right font-semibold text-ink">
                          {formatCreditHours(stu.totalCreditHours)} hrs
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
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
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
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
        onClose={() => setSelectedStudent(null)}
        onUnlinked={() => {
          void loadRecords();
        }}
      />
    </AdminLayout>
  );
}
