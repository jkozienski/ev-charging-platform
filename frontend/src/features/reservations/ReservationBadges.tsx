import { StatusBadge } from '../../components/ui/StatusBadge';
import type { StatusTone } from '../../components/ui/StatusBadge';
import type { Availability, ReservationStatus } from './models';

export const statusLabels = {
  upcoming: 'Upcoming',
  'in-progress': 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
} satisfies Record<ReservationStatus, string>;

const statusTones: Record<ReservationStatus, StatusTone> = {
  upcoming: 'info',
  'in-progress': 'warning',
  completed: 'success',
  cancelled: 'neutral',
};

const availabilityLabels = {
  available: { full: 'Available', compact: 'Avail', tone: 'success' },
  occupied: { full: 'Occupied', compact: 'Resv', tone: 'warning' },
  unavailable: { full: 'Unavailable', compact: 'Maint', tone: 'error' },
} satisfies Record<Availability, { full: string; compact: string; tone: StatusTone }>;

export function ReservationBadge({ status }: { status: ReservationStatus }) {
  return <StatusBadge tone={statusTones[status]}>{statusLabels[status]}</StatusBadge>;
}

export function AvailabilityBadge({
  value,
  compact = false,
}: {
  value: Availability;
  compact?: boolean;
}) {
  const info = availabilityLabels[value];
  return (
    <StatusBadge tone={info.tone}>
      {compact ? (
        <abbr title={info.full} aria-label={info.full}>
          {info.compact}
        </abbr>
      ) : (
        info.full
      )}
    </StatusBadge>
  );
}
