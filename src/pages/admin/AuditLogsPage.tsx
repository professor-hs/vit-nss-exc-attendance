import { useCallback, useEffect, useState } from 'react';
import type { AuditLogEntry } from '@shared/types';
import { AlertBanner } from '@/components/common/AlertBanner';
import { EmptyState } from '@/components/common/EmptyState';
import {
  IconChevronLeft,
  IconChevronRight,
  IconRefresh,
  IconSearch,
} from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { AdminLayout } from '@/components/layout/AdminLayout';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [totalLogs, setTotalLogs] = useState(0);
  const [pageSize, setPageSize] = useState<25 | 50>(25);
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [actionFilter, setActionFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const currentPage = cursorStack.length;

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminSettings({
        pageSize,
        cursor: currentCursor,
      });
      setLogs(res.auditLogs);
      setTotalLogs(res.totalAuditLogs);
      setNextCursor(res.nextLogsCursor);
      setHasMore(res.hasMoreLogs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [pageSize, currentCursor]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const filteredLogs = logs.filter((log) => {
    if (actionFilter !== 'ALL' && log.action !== actionFilter) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        log.description.toLowerCase().includes(q) ||
        (log.performedByEmail ?? log.performedBy).toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const actionTypes = [
    'ATTENDANCE_UPLOADED',
    'ATTENDANCE_REMOVED',
    'ATTENDANCE_BATCH_RETRIED',
    'EVENT_CREATED',
    'EVENT_UPDATED',
    'EVENT_ARCHIVED',
    'EVENT_DELETED',
    'ROSTER_IMPORTED',
    'STUDENT_ADDED',
    'STUDENT_REMOVED',
    'FACULTY_UPDATED',
    'REPORT_EXPORTED',
    'STUDENT_VERIFIED',
    'STUDENT_UNLINKED',
    'SEMESTER_CREATED',
    'SEMESTER_UPDATED',
    'POLICY_UPDATED',
    'SUMMARIES_RECALCULATED',
  ];

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-ink">Audit Logs</h1>
            <p className="mt-1 text-sm text-subtle">
              Append-only server audit log recording administrative events, attendance uploads,
              roster imports, and report exports ({totalLogs.toLocaleString()} entries).
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="btn-secondary text-xs"
          >
            <IconRefresh className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}

        <div className="card-padded flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-md">
            <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
            <input
              type="search"
              placeholder="Filter current page by actor, action, or description…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field py-2 pl-9 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by action type"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="input-field w-auto py-2 text-xs"
            >
              <option value="ALL">All Actions</option>
              {actionTypes.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>

            <select
              aria-label="Logs per page"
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
            <LoadingScreen fullPage={false} message="Loading audit trail…" />
          ) : filteredLogs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No audit log entries found"
                description="Administrative actions are logged here automatically."
              />
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-line text-xs">
                  <thead className="bg-canvas text-left font-medium text-subtle">
                    <tr>
                      <th className="px-5 py-3">Timestamp</th>
                      <th className="px-5 py-3">Action</th>
                      <th className="px-5 py-3">Performed By</th>
                      <th className="px-5 py-3">Description</th>
                      <th className="px-5 py-3 text-right">Affected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line bg-surface">
                    {filteredLogs.map((log) => (
                      <tr key={log.logId} className="hover:bg-canvas/60">
                        <td className="whitespace-nowrap px-5 py-3.5 text-subtle">
                          {formatDateTime(log.timestamp)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <span className="rounded bg-sage px-2 py-0.5 font-mono text-[11px] font-medium text-forest-dark">
                            {log.action}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 font-medium text-ink">
                          {log.performedByEmail || log.performedBy}
                        </td>
                        <td className="px-5 py-3.5 text-muted">{log.description}</td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right font-mono font-medium text-ink">
                          {log.affectedRecords}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-muted">
                <span>
                  Page <strong className="text-ink">{currentPage}</strong> ·{' '}
                  {totalLogs.toLocaleString()} total entries
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() =>
                      setCursorStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
                    }
                    className="btn-secondary px-2.5 py-1 text-xs"
                  >
                    <IconChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={!hasMore || !nextCursor}
                    onClick={() => {
                      if (nextCursor) setCursorStack((prev) => [...prev, nextCursor]);
                    }}
                    className="btn-secondary px-2.5 py-1 text-xs"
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
    </AdminLayout>
  );
}
