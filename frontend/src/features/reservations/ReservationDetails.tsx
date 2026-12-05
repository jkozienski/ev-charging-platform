import { CalendarPlus, Download, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button, IconButton } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { formatDuration, formatPercent, formatTimestamp, timeZone } from '../../lib/time';
import { ReservationError } from '../../services/contracts';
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
  const escaped = /^[=+\-@\t\r\n]/.test(value.trimStart()) ? `'${value}` : value;
  return `"${escaped.replaceAll('"', '""')}"`;
}

function exportReservation(reservation: Reservation, station: Station, type: 'csv' | 'ics') {
  const { id, start, end, duration } = reservation;
  if (type === 'csv') {
    const row = [id, station.id, station.location, start, end, String(duration), 'Demo']
      .map(csvCell)
      .join(',');
    download(
      `${id}.csv`,
      'text/csv;charset=utf-8',
      `Reservation,Station,Location,Start UTC,End UTC,Hours,Mode\r\n${row}\r\n`,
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
    'PRODID:-//EV Charging Planner//Demo//EN',
    'BEGIN:VEVENT',
    `UID:${id}@ev-charging-demo.invalid`,
    `DTSTAMP:${icsTime(new Date().toISOString())}`,
    `DTSTART:${icsTime(start)}`,
    `DTEND:${icsTime(end)}`,
    `SUMMARY:Demo charging reservation ${id} - ${station.id}`,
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
}: {
  reservation: Reservation;
  station: Station;
  status: ReservationStatus;
  onClose: () => void;
  onCancel: (id: string) => Promise<void>;
}) {
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const cancelling = useRef(false);

  async function cancel() {
    if (cancelling.current) return;
    cancelling.current = true;
    setPending(true);
    setError('');
    try {
      await onCancel(reservation.id);
      setConfirm(false);
    } catch (reason) {
      setError(
        reason instanceof ReservationError
          ? reason.message
          : 'Could not cancel the demo reservation.',
      );
    } finally {
      cancelling.current = false;
      setPending(false);
    }
  }

  return (
    <aside className="reservation-details" aria-label="Reservation details">
      <div className="reservation-details__title">
        <div>
          <p>{reservation.id}</p>
          <h2>Reservation details</h2>
        </div>
        <IconButton icon={X} label="Close panel" onClick={onClose} />
      </div>
      <dl className="summary-list">
        <div>
          <dt>Status</dt>
          <dd>
            <ReservationBadge status={status} />
          </dd>
        </div>
        <div>
          <dt>Charging station</dt>
          <dd>
            {station.id} · {station.location}
          </dd>
        </div>
        <div>
          <dt>Start time</dt>
          <dd>{formatTimestamp(reservation.start)}</dd>
        </div>
        <div>
          <dt>End time</dt>
          <dd>{formatTimestamp(reservation.end)}</dd>
        </div>
        <div>
          <dt>Duration</dt>
          <dd>{formatDuration(reservation.duration)}</dd>
        </div>
        <div>
          <dt>Est. clean energy</dt>
          <dd>
            {reservation.clean === null ? (
              '—'
            ) : (
              <StatusBadge tone="success">{formatPercent(reservation.clean)} clean</StatusBadge>
            )}
          </dd>
        </div>
      </dl>
      <p className="metadata">UK time ({timeZone})</p>
      <div className="reservation-details__actions">
        <Button onClick={() => exportReservation(reservation, station, 'csv')}>
          <Download size={16} aria-hidden="true" /> Export to CSV
        </Button>
        <Button onClick={() => exportReservation(reservation, station, 'ics')}>
          <CalendarPlus size={16} aria-hidden="true" /> Export to calendar
        </Button>
        {status === 'upcoming' && (
          <Button
            className="button--danger"
            onClick={() => {
              setError('');
              setConfirm(true);
            }}
          >
            Cancel reservation
          </Button>
        )}
      </div>
      <Dialog
        title="Cancel reservation"
        closeLabel="Close confirmation"
        open={confirm}
        onClose={() => setConfirm(false)}
        dismissible={!pending}
        footer={
          <>
            <Button onClick={() => setConfirm(false)} disabled={pending}>
              Keep reservation
            </Button>
            <Button className="button--danger" onClick={() => void cancel()} disabled={pending}>
              {pending ? 'Cancelling…' : 'Confirm cancellation'}
            </Button>
          </>
        }
      >
        <p>
          Cancel demo reservation {reservation.id} at {station.location}?
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </Dialog>
    </aside>
  );
}
