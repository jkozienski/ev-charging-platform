import { usePreferences } from '../../app/Preferences';
import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { SegmentedControl, Select, ViewSettings } from '../../components/ui/Controls';
import { DataError, LoadingPanel } from '../../components/ui/DataState';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import {
  makeTimeline,
  timelineSpan,
  TimelineHeader,
  TimelineTrack,
} from '../../components/ui/Timeline';
import { dayStart, durations, hourMs, localFields, shiftDay, timeZone } from '../../lib/time';
import type { Duration } from '../../lib/time';
import { rankChargingWindows } from '../energy/charging-windows';
import { useEnergy } from '../energy/EnergyProvider';
import type { ChargingWindow } from '../energy/models';
import { useChargingWindows } from '../energy/useChargingWindows';
import { availabilityForPeriod } from '../reservations/models';
import { useReservations } from '../reservations/useReservations';
import { DeparturePlanner } from './DeparturePlanner';
import './planner.css';

export function ChargingPlanner() {
  const { t } = usePreferences();
  const [mode, setMode] = useState<'duration' | 'departure'>('duration');
  return (
    <>
      <PageHeader title={t('Charging Planner')} />
      <div className="workspace-toolbar planner-mode">
        <SegmentedControl
          label={t('Planning mode')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'duration', label: t('Charge by Duration') },
            { value: 'departure', label: t('Charge by Departure') },
          ]}
        />
      </div>
      <div hidden={mode !== 'duration'}>
        <DurationPlanner />
      </div>
      {mode === 'departure' && <DeparturePlanner />}
    </>
  );
}

function DurationPlanner() {
  const { t, format } = usePreferences();
  const { formatDuration, formatPercent, formatPeriod, formatTimestamp, formatTime } = format;
  const durationOptions = durations.map((value) => ({
    value,
    label: t('{hours}h', { hours: value }),
  }));
  const {
    now,
    schedule,
    refreshing,
    error: scheduleError,
    retry: refreshSchedule,
    openBooking,
  } = useReservations();
  const { report, error: forecastError, retry: retryForecast } = useEnergy();
  const today = localFields(now).date;
  const [duration, setDuration] = useState<Duration>(3);
  const [scope, setScope] = useState('both');
  const [alternatives, setAlternatives] = useState(true);
  const [revision, setRevision] = useState(0);
  const [searchedRange, setSearchedRange] = useState<string>();
  const startDay = shiftDay(today, scope === 'day-after' ? 2 : 1);
  const endDay = shiftDay(today, scope === 'tomorrow' ? 2 : 3);
  const { data: windows, error } = useChargingWindows(startDay, endDay, duration, revision);
  const availableSchedule = refreshing || scheduleError ? undefined : schedule;
  const countAvailable = (window: ChargingWindow) => {
    if (!availableSchedule) return;
    return availableSchedule.stations.filter(
      (station) =>
        availabilityForPeriod(station, availableSchedule.reservations, window) === 'available',
    ).length;
  };
  const options = windows?.map((window) => ({ window, available: countAvailable(window) })) ?? [];
  const [cleanest, ...otherOptions] = options;
  const recommended = cleanest?.window;
  const listedAlternative = otherOptions.find(
    ({ available }) => available !== undefined && available > 0,
  );
  const allListedOccupied = cleanest?.available === 0 && !listedAlternative;
  const rangeKey = `${startDay}/${endDay}/${duration}/${revision}`;
  const searched = allListedOccupied && searchedRange === rangeKey;
  const extraWindow =
    searched && availableSchedule && report
      ? rankChargingWindows(report.intervals, { startDay, endDay }, duration).find(
          (window) => (countAvailable(window) ?? 0) > 0,
        )
      : undefined;
  const extraOption = extraWindow && {
    window: extraWindow,
    available: countAvailable(extraWindow),
  };
  const alternative = cleanest?.available === 0 ? (listedAlternative ?? extraOption) : undefined;
  const timelineOptions = alternatives
    ? [...options, ...(extraOption ? [extraOption] : [])]
    : options.slice(0, 1);
  const coverage = recommended?.rangeCoverage;
  const scale = makeTimeline(startDay, endDay, 6, format);
  const forecastHours = (dayStart(shiftDay(today, 3)) - dayStart(shiftDay(today, 1))) / hourMs;

  function refreshResults() {
    refreshSchedule();
    setRevision((value) => value + 1);
  }

  function reserve(window: ChargingWindow) {
    openBooking({ start: window.start, duration: window.duration ?? duration });
  }

  function availabilityBadge(available: number | undefined, summary = false) {
    if (available === undefined) {
      return <StatusBadge>{t(scheduleError ? 'Not verified' : 'Checking…')}</StatusBadge>;
    }
    const label =
      available === 0 && summary
        ? t('No free chargers')
        : t('{count}/{total} free', {
            count: available,
            total: availableSchedule?.stations.length ?? 0,
          });
    return <StatusBadge tone={available === 0 ? 'warning' : 'success'}>{label}</StatusBadge>;
  }

  return (
    <>
      <div className="workspace-toolbar">
        <div className="planner-duration">
          <span>{t('Duration')}</span>
          <SegmentedControl
            options={durationOptions}
            label={t('Charging duration')}
            value={duration}
            onChange={(value) => {
              setDuration(value);
              refreshResults();
            }}
          />
        </div>
        <div className="toolbar-icon">
          <CalendarDays size={16} aria-hidden="true" />
          <Select
            label={t('Forecast period')}
            value={scope}
            onChange={(value) => {
              setScope(value);
              refreshResults();
            }}
          >
            <option value="both">
              {t('Tomorrow – Day after ({hours}h)', { hours: forecastHours })}
            </option>
            <option value="tomorrow">{t('Tomorrow')}</option>
            <option value="day-after">{t('Day after tomorrow')}</option>
          </Select>
        </div>
        <ViewSettings>
          <label>
            <input
              type="checkbox"
              checked={alternatives}
              onChange={(event) => setAlternatives(event.currentTarget.checked)}
            />{' '}
            {t('Show alternatives')}
          </label>
        </ViewSettings>
      </div>

      {recommended ? (
        <section className="panel planner-result" aria-label={t('Recommended charging window')}>
          <div className="planner-result__fields">
            <span className="planner-result__badge">
              <i className="window-dot window-dot--best" aria-hidden="true" />
              <StatusBadge tone="info">{t('Cleanest window')}</StatusBadge>
              {availabilityBadge(cleanest?.available, true)}
              {recommended.forecast?.status === 'stale' && (
                <StatusBadge tone="warning">{t('Stale forecast')}</StatusBadge>
              )}
            </span>
            <dl>
              <div>
                <dt>{t('Start')}</dt>
                <dd>{formatTimestamp(recommended.start)}</dd>
              </div>
              <div>
                <dt>{t('End')}</dt>
                <dd>{formatTimestamp(recommended.end)}</dd>
              </div>
              <div>
                <dt>{t('Duration')}</dt>
                <dd>{formatDuration(recommended.duration ?? duration)}</dd>
              </div>
              <div>
                <dt>{t('Average clean energy')}</dt>
                <dd className="clean-value">{formatPercent(recommended.clean)}</dd>
              </div>
            </dl>
          </div>
          {alternative ? (
            <div className="planner-result__alternative">
              <div>
                <strong>{t('Best available alternative')}</strong>
                <p className="metadata">
                  {formatPeriod(alternative.window.start, alternative.window.end)} ·{' '}
                  {formatPercent(alternative.window.clean)}
                </p>
              </div>
              {availabilityBadge(alternative.available)}
              <Button variant="primary" onClick={() => reserve(alternative.window)}>
                {t('Reserve alternative')}
              </Button>
            </div>
          ) : cleanest?.available ? (
            <Button variant="primary" onClick={() => reserve(recommended)}>
              {t('Reserve charger')}
            </Button>
          ) : null}
          {allListedOccupied && !extraOption && (
            <div className="planner-result__alternative">
              {searched && forecastError ? (
                <DataError
                  error={forecastError}
                  fallback="Could not load the energy forecast."
                  retry={retryForecast}
                />
              ) : (
                <p className="metadata" role="status">
                  {t(
                    !searched
                      ? 'No free chargers in the listed windows.'
                      : report
                        ? 'No available charging window in the selected forecast.'
                        : 'Searching the forecast…',
                  )}
                </p>
              )}
              {!searched && (
                <Button
                  onClick={() => {
                    setSearchedRange(rangeKey);
                    refreshSchedule();
                    if (forecastError) retryForecast();
                  }}
                >
                  {t('Find another available window')}
                </Button>
              )}
            </div>
          )}
        </section>
      ) : error ? (
        <DataError
          error={error}
          fallback="Could not load charging windows."
          retry={refreshResults}
        />
      ) : windows ? (
        <p className="panel data-state">
          {t('No complete forecast is available for this duration.')}
        </p>
      ) : (
        <LoadingPanel />
      )}

      {coverage && !coverage.complete && (
        <p className="metadata">
          {t('Selected period has {reported} of {expected} forecast intervals.', {
            reported: coverage.reportedIntervals,
            expected: coverage.expectedIntervals,
          })}
        </p>
      )}

      {recommended && (
        <section className="table-frame" aria-label={t('Charging window timeline')}>
          <div className="timeline planner-timeline">
            <TimelineHeader scale={scale}>
              <div className="planner-timeline__fields">
                <span>{t('Window option')}</span>
                <span>{t('Period')}</span>
                <span className="numeric">{t('Clean %')}</span>
                <span className="numeric">{t('Availability')}</span>
              </div>
            </TimelineHeader>
            {timelineOptions.map(({ window, available }, index) => {
              const period = formatPeriod(window.start, window.end);
              const label = t(
                available === 0 ? 'Unavailable window: {period}' : 'Reserve window: {period}',
                { period },
              );
              return (
                <div className="timeline-row" key={window.start}>
                  <div className="timeline-cell">
                    <div className="planner-timeline__fields">
                      <span className="planner-timeline__label">
                        <i
                          className={index === 0 ? 'window-dot window-dot--best' : 'window-dot'}
                          aria-hidden="true"
                        />
                        {index === 0
                          ? t('Cleanest window')
                          : window === alternative?.window
                            ? t('Best available alternative')
                            : t('Alternative window {number}', {
                                number: String(index).padStart(2, '0'),
                              })}
                      </span>
                      <span className="metadata">{period}</span>
                      <span className={`numeric ${index === 0 ? 'clean-value' : ''}`.trim()}>
                        {formatPercent(window.clean)}
                      </span>
                      <span className="numeric">{availabilityBadge(available)}</span>
                    </div>
                  </div>
                  <TimelineTrack scale={scale}>
                    <button
                      type="button"
                      className={`timeline-bar ${index === 0 ? 'timeline-bar--best' : 'timeline-bar--alternate'}`}
                      style={timelineSpan(scale, window)}
                      title={label}
                      aria-label={label}
                      aria-haspopup="dialog"
                      disabled={!available}
                      onClick={() => reserve(window)}
                    >
                      <span className="planner-timeline__bar-label" aria-hidden="true">
                        {formatTime(window.start).replace(/:00$/, '')}–<wbr />
                        {formatTime(window.end).replace(/:00$/, '')}
                      </span>
                    </button>
                  </TimelineTrack>
                </div>
              );
            })}
          </div>
        </section>
      )}
      <p className="metadata">{t('UK time ({zone})', { zone: timeZone })}</p>
    </>
  );
}
