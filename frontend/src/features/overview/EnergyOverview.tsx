import { useId } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../../app/Preferences';
import { paths } from '../../app/routes';
import { DataError, LoadingPanel } from '../../components/ui/DataState';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import {
  browserTimeZone,
  dayStart,
  halfHourMs,
  hourMs,
  instantMs,
  isoInstant,
  localFields,
  localStart,
  shiftDay,
} from '../../lib/time';
import { useEnergy } from '../energy/EnergyProvider';
import type { ChargingWindow, EnergyMixReport } from '../energy/models';
import { useChargingWindows } from '../energy/useChargingWindows';
import { reservationStatus } from '../reservations/models';
import type { Reservation } from '../reservations/models';
import { ReservationBadge } from '../reservations/ReservationBadges';
import { useReservations } from '../reservations/useReservations';
import './overview.css';

const windowHours = 3;

function ForecastChart({
  report,
  firstDay,
  recommended,
  now,
}: {
  report: EnergyMixReport;
  firstDay: string;
  recommended?: ChargingWindow;
  now: number;
}) {
  const { t, browserFormat } = usePreferences();
  const missingDescriptionId = useId();
  const endDay = shiftDay(firstDay, 3);
  const start = dayStart(firstDay);
  const end = dayStart(endDay);
  const width = 805;
  const left = 43;
  const bottom = 178;
  const height = 153;
  const x = (ms: number) => left + ((ms - start) / (end - start)) * width;
  const y = (value: number) => bottom - (value * height) / 100;
  const currentTime = now >= start && now < end ? isoInstant(now) : undefined;
  const values = new Map(report.intervals.map(({ start, clean }) => [instantMs(start), clean]));
  const lines: { x: number; y: number }[][] = [];
  let line: { x: number; y: number }[] = [];
  let missing = 0;
  for (let ms = start; ms < end; ms += halfHourMs) {
    const value = values.get(ms);
    if (value == null) {
      if (line.length) lines.push(line);
      line = [];
      missing++;
    } else {
      line.push({ x: x(ms), y: y(value) });
    }
  }
  if (line.length) lines.push(line);
  const localToday = localFields(now, browserTimeZone).date;
  const relativeDays = new Map([
    [localToday, t('Today')],
    [shiftDay(localToday, 1), t('Tomorrow')],
    [shiftDay(localToday, 2), t('Day after')],
  ]);
  const days: { day: string; from: number; to: number }[] = [];
  const lastTick = end - halfHourMs;
  const lastLocalDay = localFields(end - 1, browserTimeZone).date;
  const hourLabels = [start];
  for (
    let day = localFields(start, browserTimeZone).date;
    day <= lastLocalDay;
    day = shiftDay(day, 1)
  ) {
    const midnight = dayStart(day, browserTimeZone);
    const noon = localStart(day, '12:00', undefined, browserTimeZone);
    days.push({
      day,
      from: Math.max(midnight, start),
      to: Math.min(dayStart(shiftDay(day, 1), browserTimeZone), end),
    });
    for (const tick of noon ? [midnight, instantMs(noon)] : [midnight]) {
      if (tick >= start + 3 * hourMs && tick <= lastTick - 3 * hourMs) hourLabels.push(tick);
    }
  }
  hourLabels.push(lastTick);

  return (
    <section className="panel overview-chart" aria-labelledby="overview-forecast-title">
      <div className="section-heading">
        <div>
          <h2 id="overview-forecast-title">{t('Clean energy forecast (3 days)')}</h2>
          <p className="metadata">
            {t('Half-hourly clean energy share.')}{' '}
            {t('Time zone ({zone})', { zone: browserTimeZone })}
          </p>
        </div>
        <div className="chart-legend">
          <span>
            <i className="overview-chart__line-key" />
            {t('Clean energy %')}
          </span>
          {recommended && (
            <span>
              <i className="overview-chart__window-key" />
              {t('Optimal 3-hour window')}
            </span>
          )}
          {currentTime && lines.length > 0 && (
            <span>
              <i className="overview-chart__now-key" aria-hidden="true" />
              {t('Current time')} · {browserFormat.formatTime(currentTime)}
            </span>
          )}
          <Link to={paths.mix}>{t('Energy Mix')}</Link>
        </div>
      </div>
      {lines.length ? (
        <div className="overview-chart__scroll">
          <svg
            viewBox="0 0 860 220"
            role="img"
            aria-label={t('Half-hourly clean energy forecast chart')}
            aria-describedby={missing > 0 ? missingDescriptionId : undefined}
          >
            {[0, 25, 50, 75, 100].map((value) => (
              <g key={value}>
                <line
                  className="overview-chart__grid"
                  x1={left}
                  x2={left + width}
                  y1={y(value)}
                  y2={y(value)}
                />
                <text x={left - 7} y={y(value) + 4} textAnchor="end">
                  {value}%
                </text>
              </g>
            ))}
            {days.map(({ day, from, to }) => {
              const startX = x(from);
              const endX = x(to);
              const date = browserFormat.formatDay(day);
              const relative = relativeDays.get(day);
              return (
                <g key={day}>
                  {from > start && (
                    <line
                      className="overview-chart__separator"
                      x1={startX}
                      x2={startX}
                      y1={y(100)}
                      y2={bottom}
                    />
                  )}
                  {to - from >= 6 * hourMs && (
                    <text x={(startX + endX) / 2} y={197} textAnchor="middle">
                      {relative ? `${relative} (${date})` : date}
                    </text>
                  )}
                </g>
              );
            })}
            {hourLabels.map((ms, index) => (
              <text
                className="overview-chart__time"
                key={ms}
                x={x(ms)}
                y={213}
                textAnchor={
                  index === 0 ? 'start' : index === hourLabels.length - 1 ? 'end' : 'middle'
                }
              >
                {browserFormat.formatTime(isoInstant(ms))}
              </text>
            ))}
            {recommended && (
              <rect
                className="overview-chart__window"
                x={x(instantMs(recommended.start))}
                y={y(100)}
                height={height}
                width={x(instantMs(recommended.end)) - x(instantMs(recommended.start))}
              />
            )}
            {lines.map((points) => {
              const first = points[0];
              const last = points.at(-1);
              if (!first || !last) return null;
              if (first === last)
                return (
                  <circle
                    key={first.x}
                    className="overview-chart__point"
                    cx={first.x}
                    cy={first.y}
                    r={2}
                  />
                );
              const coordinates = points.map((point) => `${point.x},${point.y}`).join(' ');
              return (
                <g key={first.x}>
                  <polygon
                    className="overview-chart__area"
                    points={`${first.x},${bottom} ${coordinates} ${last.x},${bottom}`}
                  />
                  <polyline className="overview-chart__line" points={coordinates} />
                </g>
              );
            })}
            {currentTime && (
              <line className="overview-chart__now" x1={x(now)} x2={x(now)} y1={y(100)} y2={bottom}>
                <title>
                  {t('Current time')} · {browserFormat.formatTimestamp(currentTime)}
                </title>
              </line>
            )}
          </svg>
        </div>
      ) : (
        <p className="metadata">{t('No forecast data')}</p>
      )}
      {missing > 0 && (
        <p className="metadata" id={missingDescriptionId}>
          {t('Missing forecast intervals: {count}', { count: missing })}
        </p>
      )}
    </section>
  );
}

function UpcomingReservations({ upcoming }: { upcoming: readonly Reservation[] }) {
  const { t, format } = usePreferences();
  const { schedule, error, retry } = useReservations();
  return (
    <section aria-labelledby="overview-reservations-title">
      <div className="section-heading table-heading">
        <h2 id="overview-reservations-title">{t('Next upcoming reservations')}</h2>
        <div className="workspace-toolbar overview-link">
          <Link to={paths.stations}>{t('Charging Stations')}</Link>
          <Link to={paths.reservations}>{t('All reservations')}</Link>
        </div>
      </div>
      {schedule ? (
        upcoming.length ? (
          <div className="table-frame">
            <table className="data-table" aria-labelledby="overview-reservations-title">
              <thead>
                <tr>
                  {(
                    [
                      'Reservation',
                      'Station',
                      'Scheduled window',
                      'Duration',
                      'Est. clean energy',
                      'Status',
                    ] as const
                  ).map((label) => (
                    <th scope="col" key={label}>
                      {t(label)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {upcoming.slice(0, 3).map((reservation) => {
                  const location = schedule.stations.find(
                    ({ id }) => id === reservation.stationId,
                  )?.location;
                  return (
                    <tr key={reservation.id}>
                      <th scope="row">
                        <Link
                          to={`${paths.reservations}?reservation=${encodeURIComponent(reservation.id)}`}
                        >
                          {reservation.id}
                        </Link>
                      </th>
                      <td>
                        {reservation.stationId}
                        {location && ` — ${location}`}
                      </td>
                      <td>{format.formatPeriod(reservation.start, reservation.end)}</td>
                      <td>{format.formatDuration(reservation.duration)}</td>
                      <td className={reservation.clean === null ? undefined : 'clean-value'}>
                        {format.formatPercent(reservation.clean)}
                      </td>
                      <td>
                        <ReservationBadge status="upcoming" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="panel data-state">{t('No upcoming reservations.')}</p>
        )
      ) : error ? (
        <DataError error={error} fallback="Could not load the charging schedule." retry={retry} />
      ) : (
        <LoadingPanel />
      )}
    </section>
  );
}

export function EnergyOverview() {
  const { t, format } = usePreferences();
  const { firstDay, report, error, retry } = useEnergy();
  const { now, schedule } = useReservations();
  const windows = useChargingWindows(shiftDay(firstDay, 1), shiftDay(firstDay, 3), windowHours);
  const recommended = windows.data?.[0];
  const today = report?.days.find(({ day }) => day === firstDay);
  const cleanest = report?.days.find(({ day }) => day === report.cleanestDay);
  const upcoming = (schedule?.reservations ?? [])
    .filter((entry) => entry.owner === 'self' && reservationStatus(entry, now) === 'upcoming')
    .sort((a, b) => instantMs(a.start) - instantMs(b.start));

  return (
    <>
      <PageHeader title={t('Energy Overview')} />
      <section className="panel overview-summary" aria-label={t('Energy summary')}>
        <div>
          <span>{t('Clean energy today')}</span>
          <div className="overview-summary__value">
            <strong>{format.formatPercent(today?.clean ?? null)}</strong>
            {today && today.reportedIntervals < today.expectedIntervals && (
              <StatusBadge tone="warning">{t('Incomplete')}</StatusBadge>
            )}
          </div>
        </div>
        <div>
          <span>{t('Cleanest day')}</span>
          <div className="overview-summary__value">
            <strong>{format.formatPercent(cleanest?.clean ?? null)}</strong>
            {cleanest && <span>{format.formatDay(cleanest.day)}</span>}
          </div>
        </div>
        <div>
          <span>
            {t('Best window (3h)')} <Link to={paths.planner}>{t('Planner')}</Link>
          </span>
          <strong className="overview-summary__period">
            {recommended ? format.formatPeriod(recommended.start, recommended.end) : '—'}
          </strong>
        </div>
        <div>
          <span>
            {t('Upcoming reservations')} <Link to={paths.reservations}>{t('View list')}</Link>
          </span>
          <strong>{schedule ? upcoming.length : '—'}</strong>
        </div>
      </section>
      {report ? (
        <ForecastChart report={report} firstDay={firstDay} recommended={recommended} now={now} />
      ) : error ? (
        <DataError error={error} fallback="Could not load the energy forecast." retry={retry} />
      ) : (
        <LoadingPanel />
      )}
      <UpcomingReservations upcoming={upcoming} />
    </>
  );
}
