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
import type { ChargingWindow } from '../energy/models';
import { useChargingWindows } from '../energy/useChargingWindows';
import { useReservations } from '../reservations/useReservations';
import './planner.css';

export function ChargingPlanner() {
  const { t, format } = usePreferences();
  const { formatDuration, formatPercent, formatPeriod, formatTimestamp, formatTime } = format;
  const durationOptions = durations.map((value) => ({
    value,
    label: t('{hours}h', { hours: value }),
  }));
  const { now, openBooking } = useReservations();
  const today = localFields(now).date;
  const [duration, setDuration] = useState<Duration>(3);
  const [scope, setScope] = useState('both');
  const [alternatives, setAlternatives] = useState(true);
  const [request, setRequest] = useState({ duration: 3 as Duration, scope: 'both', revision: 0 });
  const startDay = shiftDay(today, request.scope === 'day-after' ? 2 : 1);
  const endDay = shiftDay(today, request.scope === 'tomorrow' ? 2 : 3);
  const { data: windows, error } = useChargingWindows(
    startDay,
    endDay,
    request.duration,
    request.revision,
  );
  const recommended = windows?.[0];
  const coverage = recommended?.rangeCoverage;
  const scale = makeTimeline(startDay, endDay, 6, format);
  const forecastHours = (dayStart(shiftDay(today, 3)) - dayStart(shiftDay(today, 1))) / hourMs;

  function reserve(window: ChargingWindow) {
    openBooking({ start: window.start, duration: window.duration ?? request.duration });
  }

  return (
    <>
      <PageHeader title={t('Charging Planner')} />
      <form
        className="workspace-toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          setRequest((previous) => ({ duration, scope, revision: previous.revision + 1 }));
        }}
      >
        <div className="planner-duration">
          <span>{t('Duration')}</span>
          <SegmentedControl
            options={durationOptions}
            label={t('Charging duration')}
            value={duration}
            onChange={setDuration}
          />
        </div>
        <div className="toolbar-icon">
          <CalendarDays size={16} aria-hidden="true" />
          <Select label={t('Forecast period')} value={scope} onChange={setScope}>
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
        <Button type="submit" variant="primary">
          {t('Find optimal window')}
        </Button>
      </form>

      {recommended ? (
        <section className="panel planner-result" aria-label={t('Recommended charging window')}>
          <div className="planner-result__fields">
            <span className="planner-result__badge">
              <i className="window-dot window-dot--best" aria-hidden="true" />
              <StatusBadge tone="success">{t('Optimal window')}</StatusBadge>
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
                <dd>{formatDuration(recommended.duration ?? request.duration)}</dd>
              </div>
              <div>
                <dt>{t('Average clean energy')}</dt>
                <dd className="clean-value">{formatPercent(recommended.clean)}</dd>
              </div>
            </dl>
          </div>
          <Button variant="primary" onClick={() => reserve(recommended)}>
            {t('Reserve charger')}
          </Button>
        </section>
      ) : error ? (
        <DataError
          error={error}
          fallback="Could not load charging windows."
          retry={() => setRequest((previous) => ({ ...previous, revision: previous.revision + 1 }))}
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
                <span className="numeric">{t('Status')}</span>
              </div>
            </TimelineHeader>
            {(alternatives ? windows : [recommended])?.map((window, index) => {
              const period = formatPeriod(window.start, window.end);
              const reserveLabel = t('Reserve window: {period}', { period });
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
                          ? t('Recommended window')
                          : t('Alternative window {number}', {
                              number: String(index).padStart(2, '0'),
                            })}
                      </span>
                      <span className="metadata">{period}</span>
                      <span className={`numeric ${index === 0 ? 'clean-value' : ''}`.trim()}>
                        {formatPercent(window.clean)}
                      </span>
                      <span className="numeric">
                        <StatusBadge tone={index === 0 ? 'success' : 'info'}>
                          {t(index === 0 ? 'OPT' : 'ALT')}
                        </StatusBadge>
                      </span>
                    </div>
                  </div>
                  <TimelineTrack scale={scale}>
                    <button
                      type="button"
                      className={`timeline-bar ${index === 0 ? 'timeline-bar--best' : 'timeline-bar--alternate'}`}
                      style={timelineSpan(scale, window)}
                      title={reserveLabel}
                      aria-label={reserveLabel}
                      aria-haspopup="dialog"
                      onClick={() => reserve(window)}
                    >
                      {formatTime(window.start).replace(/:00$/, '')}–<wbr />
                      {formatTime(window.end).replace(/:00$/, '')}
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
