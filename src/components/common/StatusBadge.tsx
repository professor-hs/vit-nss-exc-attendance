import type { EventStatus } from '@shared/types';
import { IconCheck } from './Icons';

const eventStatusStyles: Record<EventStatus, string> = {
  Draft: 'bg-canvas text-muted border-line',
  Published: 'bg-sage text-forest-dark border-sage-border',
  Completed: 'bg-success-bg text-success border-success-border',
  Archived: 'bg-warning-bg text-warning border-warning-border',
};

export function EventStatusBadge({ status }: { status: EventStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
        eventStatusStyles[status] ?? eventStatusStyles.Draft
      }`}
    >
      {status}
    </span>
  );
}

export function AttendanceStatusBadge({ status = 'Present' }: { status?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-sage-border bg-sage px-2 py-0.5 text-xs font-medium text-forest-dark">
      <IconCheck className="h-3 w-3 text-forest" />
      {status}
    </span>
  );
}
