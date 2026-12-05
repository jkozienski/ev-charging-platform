import { AlertCircle, CalendarDays, CheckCircle2, Clock } from 'lucide-react';
import { useCallback, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/Controls';
import { Dialog } from '../../components/ui/Dialog';
import { StationSelect } from './StationSelect';
import { useRequest } from '../../hooks/useRequest';
import {
  durations,
  endOfBooking,
  formatDuration,
  formatPercent,
  formatTimestamp,
  halfHourMs,
  instantMs,
  localFields,
  localStart,
  timeZone,
} from '../../lib/time';
import type { Duration } from '../../lib/time';
import { ReservationError } from '../../services/contracts';
import { workspaceServices } from '../../services/workspace';
import type { BookingDefaults, BookingRequest, Schedule } from './models';
import './booking.css';

const durationOptions = durations.map((value) => ({ value, label: `${value}h` }));

export function CreateReservationDialog({
  open,
  now,
  schedule,
  defaults,
  onClose,
  onCreate,
}: {
  open: boolean;
  now: number;
  schedule: Schedule | undefined;
  defaults: BookingDefaults;
  onClose: () => void;
  onCreate: (request: BookingRequest) => Promise<void>;
}) {
  const fallbackStart = (Math.floor(now / halfHourMs) + 1) * halfHourMs;
  const [fields, setFields] = useState(() =>
    localFields(defaults.start ? instantMs(defaults.start) : fallbackStart),
  );
  const [stationId, setStationId] = useState(defaults.stationId ?? '');
  const [duration, setDuration] = useState<Duration>(defaults.duration ?? 3);
  const [submitError, setSubmitError] = useState('');
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const formId = useId();
  const stationField = useId();
  const zoneNote = useId();
  const start = localStart(fields.date, fields.time, defaults.start);
  const end = start && endOfBooking(start, duration);
  const timingError =
    !fields.date || !fields.time
      ? 'Enter a reservation date and start time.'
      : !start
        ? 'This UK local time is invalid or ambiguous. Choose a different start time.'
        : instantMs(start) <= now
          ? 'Choose a start time in the future.'
          : '';

  const checkBooking = useCallback(
    (signal: AbortSignal) =>
      open && schedule && stationId && start && !timingError
        ? workspaceServices.reservations.checkBooking({ stationId, start, duration }, signal)
        : Promise.resolve(null),
    [open, schedule, stationId, start, timingError, duration],
  );
  const estimate = useRequest(checkBooking);
  const availability = estimate.data?.availability;
  const validation =
    submitError || timingError || (estimate.error ? 'Could not verify station availability.' : '');
  const availabilityText =
    availability === 'available'
      ? 'Station available in demo schedule'
      : availability === 'occupied'
        ? 'This station is already reserved during part of the selected period.'
        : availability === 'unavailable'
          ? 'This station is under maintenance during the selected period.'
          : !schedule
            ? 'Demo stations are loading…'
            : !stationId
              ? 'Select a charging station to check availability.'
              : timingError || estimate.error
                ? 'Station availability could not be verified.'
                : 'Checking demo availability…';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !start || !stationId || timingError || availability !== 'available')
      return;
    submitting.current = true;
    setPending(true);
    setSubmitError('');
    try {
      await onCreate({ stationId, start, duration });
    } catch (error) {
      setSubmitError(
        error instanceof ReservationError
          ? error.message
          : 'Could not create the demo reservation.',
      );
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function updateTime(field: 'date' | 'time', value: string) {
    setFields((current) => ({ ...current, [field]: value }));
    setSubmitError('');
  }

  return (
    <Dialog
      title="Create reservation"
      closeLabel="Close dialog"
      open={open}
      onClose={onClose}
      dismissible={!pending}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            variant="primary"
            form={formId}
            type="submit"
            disabled={pending || availability !== 'available'}
          >
            {pending ? 'Creating…' : 'Create reservation'}
          </Button>
        </>
      }
    >
      <form
        className="booking-form"
        id={formId}
        noValidate
        onSubmit={(event) => void submit(event)}
      >
        <div className="form-field">
          <label htmlFor={stationField}>Charging station</label>
          <StationSelect
            id={stationField}
            stations={schedule?.stations ?? []}
            value={stationId}
            includeAll={false}
            placeholder="Select a charging station"
            onChange={(station) => {
              setStationId(station);
              setSubmitError('');
            }}
          />
        </div>
        <div className="booking-form__times">
          <label className="form-field">
            Reservation date
            <span className="booking-form__time-input">
              <CalendarDays size={14} aria-hidden="true" />
              <input
                type="date"
                required
                value={fields.date}
                aria-describedby={zoneNote}
                onChange={(event) => updateTime('date', event.currentTarget.value)}
              />
            </span>
          </label>
          <label className="form-field">
            Start time
            <span className="booking-form__time-input">
              <Clock size={14} aria-hidden="true" />
              <input
                type="time"
                required
                value={fields.time}
                aria-invalid={Boolean(timingError)}
                aria-describedby={zoneNote}
                onChange={(event) => updateTime('time', event.currentTarget.value)}
              />
            </span>
          </label>
        </div>
        <p id={zoneNote} className="metadata">
          UK time ({timeZone})
        </p>
        <div className="form-field">
          <span>Charging duration</span>
          <SegmentedControl
            label="Charging duration"
            options={durationOptions}
            value={duration}
            className="segments--duration"
            onChange={(value) => {
              setDuration(value);
              setSubmitError('');
            }}
          />
        </div>
        <div className="booking-summary">
          <dl className="summary-list">
            <div>
              <dt>Start</dt>
              <dd>{start ? formatTimestamp(start) : '—'}</dd>
            </div>
            <div>
              <dt>End</dt>
              <dd>{end ? formatTimestamp(end) : '—'}</dd>
            </div>
            <div>
              <dt>Duration</dt>
              <dd>{formatDuration(duration)}</dd>
            </div>
            <div>
              <dt>Estimated clean energy</dt>
              <dd className="clean-value">{formatPercent(estimate.data?.clean ?? null)}</dd>
            </div>
          </dl>
          <p
            className={`booking-availability booking-availability--${availability ?? 'unknown'}`}
            role="status"
          >
            {availability === 'available' ? (
              <CheckCircle2 size={14} aria-hidden="true" />
            ) : (
              availability && <AlertCircle size={14} aria-hidden="true" />
            )}
            {availabilityText}
          </p>
        </div>
        {validation && (
          <p className="form-error" role="alert">
            {validation}
          </p>
        )}
      </form>
    </Dialog>
  );
}
