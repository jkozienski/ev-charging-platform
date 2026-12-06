import { usePreferences } from '../../app/Preferences';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { paths } from '../../app/routes';
import { Button, IconButton } from '../../components/ui/Button';
import { SegmentedControl, ViewSettings } from '../../components/ui/Controls';
import { DataError, LoadingPanel } from '../../components/ui/DataState';
import { PageHeader } from '../../components/ui/PageHeader';
import {
  makeTimeline,
  timelineSpan,
  TimelineHeader,
  TimelineTrack,
} from '../../components/ui/Timeline';
import type { TimelineScale } from '../../components/ui/Timeline';
import { instantMs, isoInstant, localFields, monthStart, shiftDay, timeZone } from '../../lib/time';
import { useChargingWindows } from '../energy/useChargingWindows';
import type { Period } from '../reservations/models';
import { availabilityNow, overlaps } from '../reservations/models';
import { AvailabilityBadge } from '../reservations/ReservationBadges';
import { StationSelect } from '../reservations/StationSelect';
import { useReservations } from '../reservations/useReservations';
import './calendar.css';

const views = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const;
type CalendarView = (typeof views)[number]['value'];

function Shade({
  scale,
  period,
  type,
}: {
  scale: TimelineScale;
  period: Period;
  type: 'past' | 'recommended' | 'maintenance';
}) {
  const { t, format } = usePreferences();
  const position = timelineSpan(scale, period);
  return (
    position && (
      <span
        className={`timeline-shade timeline-shade--${type}`}
        style={position}
        aria-hidden={type !== 'maintenance'}
        title={
          type === 'maintenance'
            ? t('Scheduled maintenance until {end}', { end: format.formatTimestamp(period.end) })
            : undefined
        }
      >
        {type === 'maintenance' ? t('Scheduled maintenance') : null}
      </span>
    )
  );
}

export function ReservationCalendar() {
  const { t, format } = usePreferences();
  const { formatDay, formatPeriod } = format;
  const { schedule, now, error, refreshing, retry, openBooking } = useReservations();
  const today = localFields(now).date;
  const [search, setSearch] = useSearchParams();
  const [date, setDate] = useState<string>();
  const [view, setView] = useState<CalendarView>('day');
  const [showRecommended, setShowRecommended] = useState(true);
  const [showOthers, setShowOthers] = useState(true);
  const [showPast, setShowPast] = useState(true);
  const stationQuery = search.get('station');
  const selected = schedule?.stations.find((station) => station.id === stationQuery);
  const visible = selected ? [selected] : (schedule?.stations ?? []);
  const anchor = date ?? today;
  const startDay = view === 'month' ? monthStart(anchor) : anchor;
  const endDay =
    view === 'month' ? monthStart(anchor, 1) : shiftDay(startDay, view === 'week' ? 7 : 2);
  const scale = makeTimeline(
    startDay,
    endDay,
    view === 'day' ? 4 : view === 'week' ? 'date' : 'month',
    format,
  );
  const recommended = useChargingWindows(shiftDay(today, 1), shiftDay(today, 3), 3).data?.[0];
  const quickBooking =
    schedule &&
    !error &&
    !refreshing &&
    showRecommended &&
    view === 'day' &&
    recommended &&
    instantMs(recommended.start) > now &&
    timelineSpan(scale, recommended)
      ? {
          period: recommended,
          station: visible.find(
            (station) =>
              availabilityNow(station, schedule.reservations, now) === 'available' &&
              (!station.maintenance || !overlaps(station.maintenance, recommended)) &&
              !schedule.reservations.some(
                (reservation) =>
                  reservation.stationId === station.id &&
                  !reservation.cancelled &&
                  overlaps(reservation, recommended),
              ),
          ),
        }
      : undefined;

  function changePeriod(direction: -1 | 1) {
    setDate(
      view === 'month'
        ? monthStart(anchor, direction)
        : shiftDay(anchor, direction * (view === 'week' ? 7 : 1)),
    );
  }

  return (
    <>
      <PageHeader
        title={t('Reservation Calendar')}
        actions={
          <Button variant="primary" onClick={() => openBooking({ stationId: selected?.id })}>
            {t('Create reservation')}
          </Button>
        }
      />
      <div className="section-heading">
        <div className="workspace-toolbar">
          <div className="calendar-navigation">
            <IconButton
              icon={ChevronLeft}
              label={t('Previous period')}
              onClick={() => changePeriod(-1)}
            />
            <Button onClick={() => setDate(undefined)}>{t('Today')}</Button>
            <IconButton
              icon={ChevronRight}
              label={t('Next period')}
              onClick={() => changePeriod(1)}
            />
          </div>
          <SegmentedControl
            label={t('Calendar view')}
            options={views.map(({ value, label }) => ({ value, label: t(label) }))}
            value={view}
            onChange={setView}
          />
          <StationSelect
            stations={schedule?.stations ?? []}
            label={t('Filter by charging station')}
            value={selected?.id ?? ''}
            placeholder={t('Station: All ({count})', { count: schedule?.stations.length ?? 0 })}
            onChange={(station) => setSearch(station ? { station } : {})}
          />
          <ViewSettings>
            <label>
              <input
                type="checkbox"
                checked={showOthers}
                onChange={(event) => setShowOthers(event.currentTarget.checked)}
              />{' '}
              {t('Other reservations')}
            </label>
            <label>
              <input
                type="checkbox"
                checked={showRecommended}
                onChange={(event) => setShowRecommended(event.currentTarget.checked)}
              />{' '}
              {t('Recommended clean period')}
            </label>
            <label>
              <input
                type="checkbox"
                checked={showPast}
                onChange={(event) => setShowPast(event.currentTarget.checked)}
              />{' '}
              {t('Past periods')}
            </label>
          </ViewSettings>
        </div>
        <div className="chart-legend">
          <span>
            <i className="calendar-key calendar-key--mine" aria-hidden="true" />{' '}
            {t('Your reservations')}
          </span>
          <span>
            <i className="calendar-key calendar-key--other" aria-hidden="true" />{' '}
            {t('Other reservations')}
          </span>
          <span>
            <i className="calendar-key calendar-key--clean" aria-hidden="true" />{' '}
            {t('Recommended clean')}
          </span>
          <span>
            <i className="calendar-key calendar-key--past" aria-hidden="true" />{' '}
            {t('Past / Unavailable')}
          </span>
        </div>
      </div>
      {schedule && visible.length > 0 ? (
        <section className="table-frame calendar-frame" aria-label={t('Charging station schedule')}>
          <div className="timeline calendar-timeline">
            <TimelineHeader
              scale={scale}
              dayLabel={(day) => {
                const relative =
                  day === today
                    ? ` (${t('Today')})`
                    : day === shiftDay(today, 1)
                      ? ` (${t('Tomorrow')})`
                      : '';
                return formatDay(day, 'weekday') + relative;
              }}
              label={
                view === 'day'
                  ? undefined
                  : `${formatDay(startDay)} – ${formatDay(shiftDay(endDay, -1), 'long')}`
              }
            >
              <div className="calendar-station-header">
                <strong>{t('Charging station')}</strong>
                <span>
                  {t(visible.length === 1 ? '{count} station' : '{count} stations', {
                    count: visible.length,
                  })}
                </span>
              </div>
            </TimelineHeader>
            {visible.map((station) => (
              <div className="timeline-row" key={station.id}>
                <div className="timeline-cell calendar-station">
                  <div>
                    <div className="table-icon">
                      <strong>{station.id}</strong> {station.name}
                    </div>
                    <div className="metadata">
                      {station.location} · {station.power} kW
                    </div>
                  </div>
                  <AvailabilityBadge
                    compact
                    value={
                      error || refreshing
                        ? undefined
                        : availabilityNow(station, schedule.reservations, now)
                    }
                  />
                </div>
                <TimelineTrack scale={scale}>
                  {showPast && (
                    <Shade
                      scale={scale}
                      type="past"
                      period={{ start: isoInstant(scale.start), end: isoInstant(now) }}
                    />
                  )}
                  {showRecommended && recommended && (
                    <Shade scale={scale} type="recommended" period={recommended} />
                  )}
                  {station.maintenance && (
                    <Shade scale={scale} type="maintenance" period={station.maintenance} />
                  )}
                  {quickBooking?.station?.id === station.id && (
                    <button
                      className="timeline-bar calendar-quick-reserve"
                      type="button"
                      style={timelineSpan(scale, quickBooking.period)}
                      title={t('Reserve {location}: {period}', {
                        location: station.location,
                        period: formatPeriod(quickBooking.period.start, quickBooking.period.end),
                      })}
                      aria-label={t('Reserve recommended window at {location}', {
                        location: station.location,
                      })}
                      onClick={() =>
                        openBooking({
                          stationId: station.id,
                          start: quickBooking.period.start,
                          duration: 3,
                        })
                      }
                    >
                      + {t('Reserve')}
                    </button>
                  )}
                  {now >= scale.start && now < scale.end && (
                    <span
                      className="timeline-now"
                      title={t('Current time')}
                      style={{ left: `${scale.percentAt(now)}%` }}
                    />
                  )}
                  {schedule.reservations.map((reservation) => {
                    if (reservation.stationId !== station.id || reservation.cancelled) return null;
                    const position = timelineSpan(scale, reservation);
                    if (!position) return null;
                    const period = formatPeriod(reservation.start, reservation.end);
                    if (reservation.owner === 'other')
                      return (
                        showOthers && (
                          <span
                            key={reservation.id}
                            className="timeline-bar calendar-bar--other"
                            style={position}
                            title={period}
                          >
                            {t('Reserved')}
                            <span className="sr-only">{period}</span>
                          </span>
                        )
                      );
                    return (
                      <Link
                        key={reservation.id}
                        to={`${paths.reservations}?reservation=${encodeURIComponent(reservation.id)}`}
                        className="timeline-bar calendar-bar--mine"
                        style={position}
                        aria-label={t('Open {id}, {period}', { id: reservation.id, period })}
                        title={`${reservation.id} · ${period}`}
                      >
                        {reservation.id}
                      </Link>
                    );
                  })}
                </TimelineTrack>
              </div>
            ))}
          </div>
        </section>
      ) : schedule ? (
        <p className="panel data-state">{t('No stations are available in the schedule.')}</p>
      ) : error ? (
        <DataError error={error} fallback="Could not load the charging schedule." retry={retry} />
      ) : (
        <LoadingPanel />
      )}
      <p className="metadata">
        {t('UK time ({zone})', { zone: timeZone })} · {t('Station badges show availability now')}
      </p>
    </>
  );
}
