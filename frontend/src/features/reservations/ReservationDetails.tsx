import { usePreferences } from '../../app/Preferences';
import { CalendarPlus, Download, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, IconButton } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { timeZone } from '../../lib/time';
import type { Message, Translate } from '../../locales/messages';
import { errorMessage, reservationOutcomeUnknown } from '../../services/errorMessage';
import { demoMode } from '../../services/workspace';
import type { Reservation, ReservationStatus, Station } from './models';
import { ReservationBadge } from './ReservationBadges';

function download(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value: string) {
  const escaped =
    /^[=+\-@]/.test(value.trimStart()) || /^[\t\r\n]/.test(value) ? `'${value}` : value;
  return `"${escaped.replaceAll('"', '""')}"`;
}

function exportReservation(
  reservation: Reservation,
  station: Station,
  type: 'csv' | 'ics',
  t: Translate,
) {
  const { id, start, end, duration } = reservation;
  if (type === 'csv') {
    const row = [
      id,
      station.id,
      station.location,
      start,
      end,
      String(duration),
      t(demoMode ? 'Demo data' : 'REST API'),
    ]
      .map(csvCell)
      .join(',');
    download(
      `${id}.csv`,
      'text/csv;charset=utf-8',
      (
        [
          'Reservation',
          'Station',
          'Location',
          'Start UTC',
          'End UTC',
          'Hours',
          'Data mode',
        ] as const
      )
        .map((label) => csvCell(t(label)))
        .join(',') + `\r\n${row}\r\n`,
    );
    return;
  }
  const icsTime = (iso: string) =>
    new Date(iso)
      .toISOString()
      .replaceAll(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EV Charging Planner//Reservations//EN',
    'BEGIN:VEVENT',
    `UID:${id}@ev-charging-planner.invalid`,
    `DTSTAMP:${icsTime(new Date().toISOString())}`,
    `DTSTART:${icsTime(start)}`,
    `DTEND:${icsTime(end)}`,
    `SUMMARY:${t(demoMode ? 'Demo charging reservation {id}' : 'Charging reservation {id}', { id })} - ${station.id}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  download(`${id}.ics`, 'text/calendar;charset=utf-8', lines.join('\r\n') + '\r\n');
}

export function ReservationDetails({
  reservation,
  station,
  status,
  onClose,
  onCancel,
  onRefresh,
  canCancel,
}: {
  reservation: Reservation;
  station: Station;
  status: ReservationStatus;
  onClose: () => void;
  onCancel: (id: string) => Promise<void>;
  onRefresh: () => void;
  canCancel: boolean;
}) {
  const {
    t,
    format: { formatDuration, formatPercent, formatTimestamp },
  } = usePreferences();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Message>();
  const [requiresRefresh, setRequiresRefresh] = useState(false);
  const cancelling = useRef(false);

  async function cancel() {
    if (cancelling.current || !canCancel || requiresRefresh) return;
    cancelling.current = true;
    setPending(true);
    setError(undefined);
    try {
      await onCancel(reservation.id);
      setConfirm(false);
    } catch (reason) {
      setError(errorMessage(reason, 'Could not cancel the reservation.', true));
      setRequiresRefresh(reservationOutcomeUnknown(reason));
    } finally {
      cancelling.current = false;
      setPending(false);
    }
  }

  return (
    <aside className="reservation-details" aria-label={t('Reservation details')}>
      <div className="reservation-details__title">
        <div>
          <p>{reservation.id}</p>
          <h2>{t('Reservation details')}</h2>
        </div>
        <IconButton icon={X} label={t('Close panel')} onClick={onClose} />
      </div>
      <dl className="summary-list">
        <div>
          <dt>{t('Status')}</dt>
          <dd>
            <ReservationBadge status={status} />
          </dd>
        </div>
        <div>
          <dt>{t('Charging station')}</dt>
          <dd>
            {station.id} · {station.location}
          </dd>
        </div>
        <div>
          <dt>{t('Start time')}</dt>
          <dd>{formatTimestamp(reservation.start)}</dd>
        </div>
        <div>
          <dt>{t('End time')}</dt>
          <dd>{formatTimestamp(reservation.end)}</dd>
        </div>
        <div>
          <dt>{t('Duration')}</dt>
          <dd>{formatDuration(reservation.duration)}</dd>
        </div>
        <div>
          <dt>{t('Est. clean energy')}</dt>
          <dd>
            {reservation.clean === null ? (
              '—'
            ) : (
              <StatusBadge tone="success">
                {t('{value} clean', { value: formatPercent(reservation.clean) })}
              </StatusBadge>
            )}
          </dd>
        </div>
      </dl>
      <p className="metadata">{t('UK time ({zone})', { zone: timeZone })}</p>
      <div className="reservation-details__actions">
        <Button onClick={() => exportReservation(reservation, station, 'csv', t)}>
          <Download size={16} aria-hidden="true" /> {t('Export to CSV')}
        </Button>
        <Button onClick={() => exportReservation(reservation, station, 'ics', t)}>
          <CalendarPlus size={16} aria-hidden="true" /> {t('Export to calendar')}
        </Button>
        {status === 'upcoming' && (
          <Button
            className="button--danger"
            disabled={!canCancel}
            onClick={() => {
              if (!requiresRefresh) setError(undefined);
              setConfirm(true);
            }}
          >
            {t('Cancel reservation')}
          </Button>
        )}
      </div>
      <Dialog
        title={t('Cancel reservation')}
        closeLabel={t('Close confirmation')}
        open={confirm}
        onClose={() => setConfirm(false)}
        dismissible={!pending}
        footer={
          <>
            <Button onClick={() => setConfirm(false)} disabled={pending}>
              {t('Keep reservation')}
            </Button>
            {requiresRefresh ? (
              <Button
                onClick={() => {
                  onRefresh();
                  setRequiresRefresh(false);
                  setConfirm(false);
                }}
              >
                {t('Refresh schedule')}
              </Button>
            ) : (
              <Button
                className="button--danger"
                onClick={() => void cancel()}
                disabled={pending || !canCancel}
              >
                {t(pending ? 'Cancelling…' : 'Confirm cancellation')}
              </Button>
            )}
          </>
        }
      >
        <p>
          {t(
            demoMode
              ? 'Cancel demo reservation {id} at {location}?'
              : 'Cancel reservation {id} at {location}?',
            { id: reservation.id, location: station.location },
          )}
        </p>
        {error && (
          <p className="form-error" role="alert">
            {t(error)}
          </p>
        )}
      </Dialog>
    </aside>
  );
}
