import { useCallback, useEffect, useState } from 'react';
import type { AttendanceRecord, NssEvent } from '@shared/types';
import { AlertBanner } from '@/components/common/AlertBanner';
import { IconChevronLeft, IconChevronRight } from '@/components/common/Icons';
import { LoadingScreen } from '@/components/common/LoadingScreen';
import { Modal } from '@/components/common/Modal';
import { AttendanceStatusBadge } from '@/components/common/StatusBadge';
import { api } from '@/lib/api';
import { formatCreditHours, formatDateTime, formatEventDate } from '@/lib/format';

interface EventParticipantsModalProps {
  event: NssEvent | null;
  onClose: () => void;
}

export function EventParticipantsModal({ event, onClose }: EventParticipantsModalProps) {
  const [items, setItems] = useState<
    Array<AttendanceRecord & { studentName?: string; email?: string; department?: string }>
  >([]);
  const [totalCount, setTotalCount] = useState(0);
  const [cursorStack, setCursorStack] = useState<Array<string | undefined>>([undefined]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentCursor = cursorStack[cursorStack.length - 1];
  const currentPage = cursorStack.length;

  useEffect(() => {
    setCursorStack([undefined]);
  }, [event?.eventId]);

  const loadParticipants = useCallback(async () => {
    if (!event) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.getEventAttendance({
        eventId: event.eventId,
        pageSize: 25,
        cursor: currentCursor,
      });
      setItems(res.items);
      setTotalCount(res.totalCount);
      setNextCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load event participants.');
    } finally {
      setLoading(false);
    }
  }, [event, currentCursor]);

  useEffect(() => {
    void loadParticipants();
  }, [loadParticipants]);

  return (
    <Modal
      open={Boolean(event)}
      onClose={onClose}
      title={event ? `Event Participation · ${event.eventName}` : 'Event Participation'}
      subtitle={
        event
          ? `${formatEventDate(event.eventDate)} · ${formatCreditHours(
              event.creditHours
            )} EXC hrs · ${totalCount.toLocaleString()} EXC participant(s)`
          : undefined
      }
      size="xl"
    >
      <div className="space-y-4">
        {error && <AlertBanner variant="error" message={error} />}

        {loading ? (
          <LoadingScreen fullPage={false} message="Loading participants…" />
        ) : items.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line p-8 text-center text-sm text-subtle">
            No students have been marked Present for this event yet.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="min-w-full divide-y divide-line text-xs">
                <thead className="bg-canvas text-left font-medium text-subtle">
                  <tr>
                    <th className="px-4 py-2.5">Reg No</th>
                    <th className="px-4 py-2.5">Student Name</th>
                    <th className="px-4 py-2.5">Email</th>
                    <th className="px-4 py-2.5">Uploaded</th>
                    <th className="px-4 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-surface">
                  {items.map((item) => (
                    <tr key={item.attendanceId}>
                      <td className="px-4 py-2.5 font-mono font-semibold text-ink">
                        {item.registrationNumber}
                      </td>
                      <td className="px-4 py-2.5 text-ink">{item.studentName || '—'}</td>
                      <td className="px-4 py-2.5 text-muted">{item.email || '—'}</td>
                      <td className="px-4 py-2.5 text-subtle">
                        {formatDateTime(item.uploadedAt)}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <AttendanceStatusBadge status={item.attendanceStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {(currentPage > 1 || hasMore) && (
              <div className="flex items-center justify-between text-xs text-muted">
                <span>
                  Page <strong className="text-ink">{currentPage}</strong> ·{' '}
                  {totalCount.toLocaleString()} total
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
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
