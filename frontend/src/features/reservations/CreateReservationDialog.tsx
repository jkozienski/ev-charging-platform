import { usePreferences } from '../../app/Preferences';
import { AlertCircle, CalendarDays, CheckCircle2, Clock } from 'lucide-react';
import { useCallback, useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/Controls';
import { DataError } from '../../components/ui/DataState';
import { Dialog } from '../../components/ui/Dialog';
import { StationSelect } from './StationSelect';
import { useRequest } from '../../hooks/useRequest';
import {
  durations,
  endOfBooking,
  halfHourMs,
  instantMs,
  localFields,
  localStart,
  timeZone,
} from '../../lib/time';
import type { Duration } from '../../lib/time';
import type { Message } from '../../locales/messages';
import { errorMessage, reservationOutcomeUnknown } from '../../services/errorMessage';
import { demoMode, workspaceServices } from '../../services/workspace';
import { availabilityForPeriod } from './models';
import type { BookingDefaults, BookingRequest, Schedule } from './models';
import './booking.css';

export function CreateReservationDialog({
  open,
  now,
  schedule,
  refreshing,
  defaults,
  error,
  retry,
  onClose,
  onCreate,
}: {
  open: boolean;
  now: number;
  schedule: Schedule | undefined;
  refreshing: boolean;
  defaults: BookingDefaults;
  error?: Error;
  retry: () => void;
  onClose: () => void;
  onCreate: (request: BookingRequest) => Promise<void>;
}) {
  const {
    t,
    format: { formatDuration, formatPercent, formatTimestamp },
  } = usePreferences();
  const durationOptions = durations.map((value) => ({
    value,
    label: t('{hours}h', { hours: value }),
  }));
  const fallbackStart = (Math.floor(now / halfHourMs) + 1) * halfHourMs;
  const [fields, setFields] = useState(() =>
    localFields(defaults.start ? instantMs(defaults.start) : fallbackStart),
  );
  const [stationId, setStationId] = useState(defaults.stationId ?? '');
  const [duration, setDuration] = useState<Duration>(defaults.duration ?? 3);
  const [submitError, setSubmitError] = useState<{ message: Message; refreshSchedule: boolean }>();
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const formId = useId();
  const stationField = useId();
  const zoneNote = useId();
  const start = localStart(fields.date, fields.time, defaults.start);
  const end = start && endOfBooking(start, duration);
  const scheduleReady = Boolean(schedule && !error && !refreshing);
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
      open && scheduleReady && stationId && start && !timingError
        ? workspaceServices.reservations.checkBooking({ stationId, start, duration }, signal)
        : Promise.resolve(null),
    [open, scheduleReady, stationId, start, timingError, duration],
  );
  const estimate = useRequest(checkBooking, revision);
  const availability = estimate.data?.availability;
  const validation =
    submitError?.message ||
    timingError ||
    (estimate.error ? errorMessage(estimate.error, 'Could not verify station availability.') : '');
  const availabilityText =
    availability === 'available'
      ? demoMode
        ? 'Station available in demo schedule'
        : 'Station available for this period'
      : availability === 'occupied'
        ? 'This station is already reserved during part of the selected period.'
        : availability === 'unavailable'
          ? 'This station is under maintenance during the selected period.'
          : !scheduleReady
            ? error
              ? 'Station availability could not be verified.'
              : 'Loading…'
            : !stationId
              ? 'Select a charging station to check availability.'
              : timingError || estimate.error
                ? 'Station availability could not be verified.'
                : 'Checking availability…';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      submitting.current ||
      !scheduleReady ||
      !start ||
      !stationId ||
      timingError ||
      submitError ||
      availability !== 'available'
    )
      return;
    submitting.current = true;
    setPending(true);
    setSubmitError(undefined);
    try {
      await onCreate({ stationId, start, duration });
    } catch (error) {
      setSubmitError({
        message: errorMessage(error, 'Could not create the reservation.', true),
        refreshSchedule: reservationOutcomeUnknown(error),
      });
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  function updateTime(field: 'date' | 'time', value: string) {
    setFields((current) => ({ ...current, [field]: value }));
    clearValidationError();
  }

  function clearValidationError() {
    setSubmitError((current) => (current?.refreshSchedule ? current : undefined));
  }

  return (
    <Dialog
      title={t('Create reservation')}
      closeLabel={t('Close dialog')}
      open={open}
      onClose={onClose}
      dismissible={!pending}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            {t('Cancel')}
          </Button>
          <Button
            variant="primary"
            form={formId}
            type="submit"
            disabled={
              pending || !scheduleReady || Boolean(submitError) || availability !== 'available'
            }
          >
            {t(pending ? 'Creating…' : 'Create reservation')}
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
        {open && error && (
          <DataError
            error={error}
            fallback={
              schedule ? 'Could not refresh the schedule.' : 'Could not load the charging schedule.'
            }
            retry={retry}
          />
        )}
        {schedule?.stations.length === 0 && (
          <p className="metadata">{t('No stations are available in the schedule.')}</p>
        )}
        <div className="form-field">
          <label htmlFor={stationField}>{t('Charging station')}</label>
          <StationSelect
            id={stationField}
            stations={schedule?.stations ?? []}
            value={stationId}
            includeAll={false}
            placeholder={t('Select a charging station')}
            getAvailability={(station) => {
              if (!scheduleReady || !schedule || !start || !end || timingError) return;
              if (station.id === stationId && availability) return availability;
              return availabilityForPeriod(station, schedule.reservations, { start, end });
            }}
            onChange={(station) => {
              setStationId(station);
              clearValidationError();
            }}
          />
        </div>
        <div className="booking-form__times">
          <label className="form-field">
            {t('Reservation date')}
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
            {t('Start time')}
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
          {t('UK time ({zone})', { zone: timeZone })}
        </p>
        <div className="form-field">
          <span>{t('Charging duration')}</span>
          <SegmentedControl
            label={t('Charging duration')}
            options={durationOptions}
            value={duration}
            className="segments--duration"
            onChange={(value) => {
              setDuration(value);
              clearValidationError();
            }}
          />
        </div>
        <div className="booking-summary">
          <dl className="summary-list">
            <div>
              <dt>{t('Start')}</dt>
              <dd>{start ? formatTimestamp(start) : '—'}</dd>
            </div>
            <div>
              <dt>{t('End')}</dt>
              <dd>{end ? formatTimestamp(end) : '—'}</dd>
            </div>
            <div>
              <dt>{t('Duration')}</dt>
              <dd>{formatDuration(duration)}</dd>
            </div>
            <div>
              <dt>{t('Estimated clean energy')}</dt>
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
            {t(availabilityText)}
          </p>
        </div>
        {validation && (
          <p className="form-error" role="alert">
            {t(validation)}
          </p>
        )}
        {(estimate.error || submitError) && (
          <Button
            onClick={() => {
              setSubmitError(undefined);
              if (submitError?.refreshSchedule) retry();
              setRevision((value) => value + 1);
            }}
          >
            {t(submitError?.refreshSchedule ? 'Refresh schedule' : 'Try again')}
          </Button>
        )}
      </form>
    </Dialog>
  );
}
