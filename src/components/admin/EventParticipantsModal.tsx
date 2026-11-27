import { useEffect, useState } from 'react';
import type { NssEvent } from '@shared/types';
import { MarkedAttendancePanel } from '@/components/admin/MarkedAttendancePanel';
import { Modal } from '@/components/common/Modal';
import { formatCreditHours, formatEventDate } from '@/lib/format';

interface EventParticipantsModalProps {
  event: NssEvent | null;
  onClose: () => void;
  onChanged?: () => void;
}

export function EventParticipantsModal({
  event,
  onClose,
  onChanged,
}: EventParticipantsModalProps) {
  const [liveCount, setLiveCount] = useState(event?.attendanceCount ?? 0);

  useEffect(() => {
    setLiveCount(event?.attendanceCount ?? 0);
  }, [event?.eventId, event?.attendanceCount]);

  return (
    <Modal
      open={Boolean(event)}
      onClose={onClose}
      title={event ? `Event Participation · ${event.eventName}` : 'Event Participation'}
      subtitle={
        event
          ? `${formatEventDate(event.eventDate)} · ${formatCreditHours(
              event.creditHours
            )} EXC hrs · ${liveCount.toLocaleString()} EXC participant(s)`
          : undefined
      }
      size="xl"
    >
      {event && (
        <MarkedAttendancePanel
          event={event}
          onAttendanceChanged={(remainingCount) => {
            setLiveCount(remainingCount);
            onChanged?.();
          }}
        />
      )}
    </Modal>
  );
}
