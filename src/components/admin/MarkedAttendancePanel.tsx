import { useCallback, useEffect, useState } from 'react';
import { hasAdminPermission } from '@shared/roles';
import type { AttendanceRecord, NssEvent } from '@shared/types';
import { AlertBanner } from '@/components/common/AlertBanner';
import {
  IconChevronLeft,
  IconChevronRight,
  IconRefresh,
  IconSearch,
  IconSpinner,
} from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { AttendanceStatusBadge } from '@/components/common/StatusBadge';
import { useAuth } from '@/context/AuthContext';
import { api } from '@/lib/api';
import { formatCreditHours, formatDateTime } from '@/lib/format';

type EventParticipantItem = AttendanceRecord & {
  studentName?: string;
  programme?: string;
  email?: string;
  department?: string;
  facultyName?: string;
};

interface MarkedAttendancePanelProps {
  event: NssEvent;
  refreshSignal?: number;
  onAttendanceChanged?: (remainingCount: number, message: string) => void;
}

export function MarkedAttendancePanel({
  event,
  refreshSignal = 0,
  onAttendanceChanged,
}: MarkedAttendancePanelProps) {
  const { adminRole } = useAuth();
  const canRemove = hasAdminPermission(adminRole, 'upload_attendance');

  const [items, setItems] = useState<EventParticipantItem[]>([]);
  const [totalCount, setTotalCount] = useState(event.attendanceCount ?? 0);
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [selectedRegNos, setSelectedRegNos] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [removingKey, setRemovingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const currentPage = cursorStack.length;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setCursorStack([undefined]);
    setSelectedRegNos(new Set());
  }, [event.eventId, debouncedSearch]);

  const loadParticipants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getEventAttendance({
        eventId: event.eventId,
        search: debouncedSearch || undefined,
        pageSize: 25,
        cursor: currentCursor,
      });
      setItems(res.items);
      setTotalCount(res.totalCount);
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load marked attendance.');
    } finally {
      setLoading(false);
    }
  }, [event.eventId, debouncedSearch, currentCursor]);

  useEffect(() => {
    void loadParticipants();
  }, [loadParticipants, refreshSignal]);

  const allOnPageSelected =
    items.length > 0 && items.every((item) => selectedRegNos.has(item.registrationNumber));

  const toggleSelectAllOnPage = () => {
    setSelectedRegNos((prev) => {
      const next = new Set(prev);
      if (allOnPageSelected) {
        items.forEach((item) => next.delete(item.registrationNumber));
      } else {
        items.forEach((item) => next.add(item.registrationNumber));
      }
      return next;
    });
  };

  const toggleRowSelection = (regNo: string) => {
    setSelectedRegNos((prev) => {
      const next = new Set(prev);
      if (next.has(regNo)) {
        next.delete(regNo);
      } else {
        next.add(regNo);
      }
      return next;
    });
  };

  const handleRemoveSingle = async (item: EventParticipantItem) => {
    const label = item.studentName
      ? `${item.registrationNumber} (${item.studentName})`
      : item.registrationNumber;
    const confirmed = window.confirm(
      `Remove marked attendance for ${label} from "${event.eventName}"?\n\nTheir ${formatCreditHours(
        item.creditHoursSnapshot
      )} EXC credit hour(s) for this event will be subtracted.`
    );
    if (!confirmed) return;

    setRemovingKey(item.registrationNumber);
    setError(null);
    setSuccess(null);
    try {
      const res = await api.removeEventAttendance({
        eventId: event.eventId,
        registrationNumbers: [item.registrationNumber],
      });
      setSelectedRegNos((prev) => {
        const next = new Set(prev);
        next.delete(item.registrationNumber);
        return next;
      });
      setSuccess(res.message);
      onAttendanceChanged?.(res.remainingAttendanceCount, res.message);
      setCursorStack([undefined]);
      await loadParticipants();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove attendance.');
    } finally {
      setRemovingKey(null);
    }
  };

  const handleRemoveSelected = async () => {
    const regNos = Array.from(selectedRegNos);
    if (regNos.length === 0) return;

    const confirmed = window.confirm(
      `Remove marked attendance for ${regNos.length} selected student(s) from "${event.eventName}"?\n\nTheir EXC credit hours for this event will be subtracted.`
    );
    if (!confirmed) return;

    setRemovingKey('__SELECTED__');
    setError(null);
    setSuccess(null);
    try {
      const res = await api.removeEventAttendance({
        eventId: event.eventId,
        registrationNumbers: regNos,
      });
      setSelectedRegNos(new Set());
      setSuccess(res.message);
      onAttendanceChanged?.(res.remainingAttendanceCount, res.message);
      setCursorStack([undefined]);
      await loadParticipants();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove selected attendance.');
    } finally {
      setRemovingKey(null);
    }
  };

  const handleClearAll = async () => {
    if (totalCount === 0) return;
    const confirmed = window.confirm(
      `Clear ALL marked attendance (${totalCount.toLocaleString()} record(s)) from "${event.eventName}"?\n\nEvery student's EXC credit hours for this event will be subtracted. This does not delete any students from the roster.`
    );
    if (!confirmed) return;

    setRemovingKey('__ALL__');
    setError(null);
    setSuccess(null);
    try {
      const res = await api.removeEventAttendance({
        eventId: event.eventId,
        removeAll: true,
      });
      setSelectedRegNos(new Set());
      setSuccess(res.message);
      onAttendanceChanged?.(res.remainingAttendanceCount, res.message);
      setCursorStack([undefined]);
      await loadParticipants();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to clear event attendance.');
    } finally {
      setRemovingKey(null);
    }
  };

  const busy = removingKey !== null;

  return (
    <div className="space-y-4">
      {error && <AlertBanner variant="error" message={error} onDismiss={() => setError(null)} />}
      {success && (
        <AlertBanner variant="success" message={success} onDismiss={() => setSuccess(null)} />
      )}

      {/* Search & Bulk Remove Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search Reg No, name, or faculty…"
            className="input-field py-2 pl-9 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => void loadParticipants()}
            className="btn-secondary px-2.5 py-1.5 text-xs"
          >
            <IconRefresh className="h-3.5 w-3.5" />
            Refresh
          </button>

          {canRemove && selectedRegNos.size > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRemoveSelected()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-danger-border bg-danger-bg px-3 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-danger hover:text-white disabled:opacity-60"
            >
              {removingKey === '__SELECTED__' ? (
                <>
                  <IconSpinner className="h-3.5 w-3.5" />
                  Removing…
                </>
              ) : (
                `Remove Selected (${selectedRegNos.size})`
              )}
            </button>
          )}

          {canRemove && totalCount > 0 && !debouncedSearch && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleClearAll()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-danger-border bg-surface px-3 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-danger-bg disabled:opacity-60"
            >
              {removingKey === '__ALL__' ? (
                <>
                  <IconSpinner className="h-3.5 w-3.5" />
                  Clearing…
                </>
              ) : (
                `Clear All (${totalCount.toLocaleString()})`
              )}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingScreen fullPage={false} message="Loading marked EXC attendance…" />
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line p-8 text-center text-sm text-subtle">
          {debouncedSearch
            ? `No marked EXC students matched "${debouncedSearch}".`
            : 'No EXC students are currently marked Present for this event.'}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="min-w-full divide-y divide-line text-xs">
              <thead className="bg-canvas text-left font-medium text-subtle">
                <tr>
                  {canRemove && (
                    <th className="w-10 px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all on page"
                        checked={allOnPageSelected}
                        disabled={busy}
                        onChange={toggleSelectAllOnPage}
                        className="h-3.5 w-3.5 rounded border-line text-forest focus:ring-forest"
                      />
                    </th>
                  )}
                  <th className="px-4 py-2.5">Reg No</th>
                  <th className="px-4 py-2.5">Student Name</th>
                  <th className="px-4 py-2.5">Faculty &amp; School</th>
                  <th className="px-4 py-2.5 text-right">EXC Hours</th>
                  <th className="px-4 py-2.5">Marked At</th>
                  <th className="px-4 py-2.5 text-right">Status</th>
                  {canRemove && <th className="px-4 py-2.5 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-line bg-surface">
                {items.map((item) => {
                  const isRowRemoving = removingKey === item.registrationNumber;
                  return (
                    <tr key={item.attendanceId} className="hover:bg-canvas/50">
                      {canRemove && (
                        <td className="px-3 py-2.5">
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.registrationNumber}`}
                            checked={selectedRegNos.has(item.registrationNumber)}
                            disabled={busy}
                            onChange={() => toggleRowSelection(item.registrationNumber)}
                            className="h-3.5 w-3.5 rounded border-line text-forest focus:ring-forest"
                          />
                        </td>
                      )}
                      <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-ink">
                        {item.registrationNumber}
                      </td>
                      <td className="px-4 py-2.5 text-ink">
                        <p className="font-medium">{item.studentName || '—'}</p>
                        {item.programme && (
                          <p className="text-[11px] text-subtle">{item.programme}</p>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-muted">
                        <p>{item.facultyName || '—'}</p>
                        {item.department && (
                          <p className="text-[11px] text-subtle">{item.department}</p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono font-medium text-forest">
                        {formatCreditHours(item.creditHoursSnapshot)} hrs
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-subtle">
                        {formatDateTime(item.uploadedAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        <AttendanceStatusBadge status={item.attendanceStatus} />
                      </td>
                      {canRemove && (
                        <td className="whitespace-nowrap px-4 py-2.5 text-right">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRemoveSingle(item)}
                            className="rounded-md border border-danger-border bg-surface px-2.5 py-1 text-[11px] font-medium text-danger transition-colors hover:bg-danger-bg disabled:opacity-60"
                          >
                            {isRowRemoving ? 'Removing…' : 'Remove'}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {(currentPage > 1 || hasMore) && (
            <div className="flex items-center justify-between text-xs text-muted">
              <span>
                Page <strong className="text-ink">{currentPage}</strong> ·{' '}
                {totalCount.toLocaleString()} total EXC marked
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={currentPage <= 1 || busy}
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
                  disabled={!hasMore || !nextCursor || busy}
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
          )}
        </>
      )}
    </div>
  );
}
