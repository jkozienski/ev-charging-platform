import { StatusBadge } from '../../components/ui/StatusBadge';
import { usePreferences } from '../../app/Preferences';
import type { Message } from '../../locales/messages';
import type { StatusTone } from '../../components/ui/StatusBadge';
import type { Availability, ReservationStatus } from './models';

export const statusLabels = {
  upcoming: 'Upcoming',
  'in-progress': 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
} as const satisfies Record<ReservationStatus, Message>;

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
} as const satisfies Record<Availability, { full: Message; compact: Message; tone: StatusTone }>;

export function ReservationBadge({ status }: { status: ReservationStatus }) {
  const { t } = usePreferences();
  return <StatusBadge tone={statusTones[status]}>{t(statusLabels[status])}</StatusBadge>;
}

export function AvailabilityBadge({
  value,
  compact = false,
}: {
  value?: Availability;
  compact?: boolean;
}) {
  const { t } = usePreferences();
  if (!value) return <StatusBadge>{t('Not verified')}</StatusBadge>;
  const info = availabilityLabels[value];
  return (
    <StatusBadge tone={info.tone}>
      {compact ? (
        <abbr title={t(info.full)} aria-label={t(info.full)}>
          {t(info.compact)}
        </abbr>
      ) : (
        t(info.full)
      )}
    </StatusBadge>
  );
}
