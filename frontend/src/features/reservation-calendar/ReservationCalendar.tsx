import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { paths } from '../../app/routes';
import { Button, IconButton } from '../../components/ui/Button';
import { SegmentedControl, ViewSettings } from '../../components/ui/Controls';
import { PageHeader } from '../../components/ui/PageHeader';
import {
  makeTimeline,
  timelineSpan,
  TimelineHeader,
  TimelineTrack,
} from '../../components/ui/Timeline';
import type { TimelineScale } from '../../components/ui/Timeline';
import {
  formatDay,
  formatPeriod,
  formatTimestamp,
  instantMs,
  isoInstant,
  localFields,
  monthStart,
  shiftDay,
  timeZone,
} from '../../lib/time';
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
  const position = timelineSpan(scale, period);
  return (
    position && (
      <span
        className={`timeline-shade timeline-shade--${type}`}
        style={position}
        aria-hidden={type !== 'maintenance'}
        title={
          type === 'maintenance'
            ? `Scheduled maintenance until ${formatTimestamp(period.end)}`
            : undefined
        }
      >
        {type === 'maintenance' ? 'Scheduled maintenance' : null}
      </span>
    )
  );
}

export function ReservationCalendar() {
  const { schedule, now, failed, openBooking } = useReservations();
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
  );
  const recommended = useChargingWindows(shiftDay(today, 1), shiftDay(today, 3), 3).data?.[0];
  const quickBooking =
    schedule &&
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
        title="Reservation Calendar"
        actions={
          <Button variant="primary" onClick={() => openBooking({ stationId: selected?.id })}>
            Create reservation
          </Button>
        }
      />
      <div className="section-heading">
        <div className="workspace-toolbar">
          <div className="calendar-navigation">
            <IconButton
              icon={ChevronLeft}
              label="Previous period"
              onClick={() => changePeriod(-1)}
            />
            <Button onClick={() => setDate(undefined)}>Today</Button>
            <IconButton icon={ChevronRight} label="Next period" onClick={() => changePeriod(1)} />
          </div>
          <SegmentedControl label="Calendar view" options={views} value={view} onChange={setView} />
          <StationSelect
            stations={schedule?.stations ?? []}
            label="Filter by charging station"
            value={selected?.id ?? ''}
            placeholder={`Station: All (${schedule?.stations.length ?? 0})`}
            onChange={(station) => setSearch(station ? { station } : {})}
          />
          <ViewSettings>
            <label>
              <input
                type="checkbox"
                checked={showOthers}
                onChange={(event) => setShowOthers(event.currentTarget.checked)}
              />{' '}
              Other reservations
            </label>
            <label>
              <input
                type="checkbox"
                checked={showRecommended}
                onChange={(event) => setShowRecommended(event.currentTarget.checked)}
              />{' '}
              Recommended clean period
            </label>
            <label>
              <input
                type="checkbox"
                checked={showPast}
                onChange={(event) => setShowPast(event.currentTarget.checked)}
              />{' '}
              Past periods
            </label>
          </ViewSettings>
        </div>
        <div className="chart-legend">
          <span>
            <i className="calendar-key calendar-key--mine" aria-hidden="true" /> Your reservations
          </span>
          <span>
            <i className="calendar-key calendar-key--other" aria-hidden="true" /> Other reservations
          </span>
          <span>
            <i className="calendar-key calendar-key--clean" aria-hidden="true" /> Recommended clean
          </span>
          <span>
            <i className="calendar-key calendar-key--past" aria-hidden="true" /> Past / Unavailable
          </span>
        </div>
      </div>
      {schedule ? (
        <section className="table-frame calendar-frame" aria-label="Charging station schedule">
          <div className="timeline calendar-timeline">
            <TimelineHeader
              scale={scale}
              dayLabel={(day) => {
                const relative =
                  day === today ? ' (Today)' : day === shiftDay(today, 1) ? ' (Tomorrow)' : '';
                return formatDay(day, 'weekday') + relative;
              }}
              label={
                view === 'day'
                  ? undefined
                  : `${formatDay(startDay)} – ${formatDay(shiftDay(endDay, -1), 'long')}`
              }
            >
              <div className="calendar-station-header">
                <strong>Charging station</strong>
                <span>
                  {visible.length} {visible.length === 1 ? 'station' : 'stations'}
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
                    value={availabilityNow(station, schedule.reservations, now)}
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
                      title={`Reserve ${station.location}: ${formatPeriod(quickBooking.period.start, quickBooking.period.end)}`}
                      aria-label={`Reserve recommended window at ${station.location}`}
                      onClick={() =>
                        openBooking({
                          stationId: station.id,
                          start: quickBooking.period.start,
                          duration: 3,
                        })
                      }
                    >
                      + Reserve
                    </button>
                  )}
                  {now >= scale.start && now < scale.end && (
                    <span
                      className="timeline-now"
                      title="Current time"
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
                            Reserved <span className="sr-only">{period}</span>
                          </span>
                        )
                      );
                    return (
                      <Link
                        key={reservation.id}
                        to={`${paths.reservations}?reservation=${reservation.id}`}
                        className="timeline-bar calendar-bar--mine"
                        style={position}
                        aria-label={`Open ${reservation.id}, ${period}`}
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
      ) : (
        <p className="metadata" role="status">
          {failed ? 'Could not load the demo schedule.' : 'Loading demo schedule…'}
        </p>
      )}
      <p className="metadata">UK time ({timeZone}) · Station badges show availability now</p>
    </>
  );
}
