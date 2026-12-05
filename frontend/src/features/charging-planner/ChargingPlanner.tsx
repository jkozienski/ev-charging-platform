import { CalendarDays } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { SegmentedControl, Select, ViewSettings } from '../../components/ui/Controls';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatusBadge } from '../../components/ui/StatusBadge';
import {
  makeTimeline,
  timelineSpan,
  TimelineHeader,
  TimelineTrack,
} from '../../components/ui/Timeline';
import {
  dayStart,
  durations,
  formatDuration,
  formatPercent,
  formatPeriod,
  formatTimestamp,
  formatTime,
  hourMs,
  localFields,
  shiftDay,
  timeZone,
} from '../../lib/time';
import type { Duration } from '../../lib/time';
import type { ChargingWindow } from '../energy/models';
import { useChargingWindows } from '../energy/useChargingWindows';
import { useReservations } from '../reservations/useReservations';
import './planner.css';

const durationOptions = durations.map((value) => ({ value, label: `${value}h` }));

export function ChargingPlanner() {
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
  const scale = makeTimeline(startDay, endDay, 6);
  const forecastHours = (dayStart(shiftDay(today, 3)) - dayStart(shiftDay(today, 1))) / hourMs;

  function reserve(window: ChargingWindow) {
    openBooking({ start: window.start, duration: request.duration });
  }

  return (
    <>
      <PageHeader title="Charging Planner" />
      <form
        className="workspace-toolbar"
        onSubmit={(event) => {
          event.preventDefault();
          setRequest((previous) => ({ duration, scope, revision: previous.revision + 1 }));
        }}
      >
        <div className="planner-duration">
          <span>Duration</span>
          <SegmentedControl
            options={durationOptions}
            label="Charging duration"
            value={duration}
            onChange={setDuration}
          />
        </div>
        <div className="toolbar-icon">
          <CalendarDays size={16} aria-hidden="true" />
          <Select label="Forecast period" value={scope} onChange={setScope}>
            <option value="both">Tomorrow – Day after ({forecastHours}h)</option>
            <option value="tomorrow">Tomorrow</option>
            <option value="day-after">Day after tomorrow</option>
          </Select>
        </div>
        <ViewSettings>
          <label>
            <input
              type="checkbox"
              checked={alternatives}
              onChange={(event) => setAlternatives(event.currentTarget.checked)}
            />{' '}
            Show alternatives
          </label>
        </ViewSettings>
        <Button type="submit" variant="primary">
          Find optimal window
        </Button>
      </form>

      {recommended ? (
        <section className="panel planner-result" aria-label="Recommended charging window">
          <div className="planner-result__fields">
            <span className="planner-result__badge">
              <i className="window-dot window-dot--best" aria-hidden="true" />
              <StatusBadge tone="success">Optimal window</StatusBadge>
            </span>
            <dl>
              <div>
                <dt>Start</dt>
                <dd>{formatTimestamp(recommended.start)}</dd>
              </div>
              <div>
                <dt>End</dt>
                <dd>{formatTimestamp(recommended.end)}</dd>
              </div>
              <div>
                <dt>Duration</dt>
                <dd>{formatDuration(request.duration)}</dd>
              </div>
              <div>
                <dt>Average clean energy</dt>
                <dd className="clean-value">{formatPercent(recommended.clean)}</dd>
              </div>
            </dl>
          </div>
          <Button variant="primary" onClick={() => reserve(recommended)}>
            Reserve charger
          </Button>
        </section>
      ) : (
        <p className="metadata" role="status">
          {error
            ? 'Could not load demo charging windows.'
            : windows
              ? 'No complete forecast is available for this duration.'
              : 'Finding a demo charging window…'}
        </p>
      )}

      {recommended && (
        <section className="table-frame" aria-label="Charging window timeline">
          <div className="timeline planner-timeline">
            <TimelineHeader scale={scale}>
              <div className="planner-timeline__fields">
                <span>Window option</span>
                <span>Period</span>
                <span className="numeric">Clean %</span>
                <span className="numeric">Status</span>
              </div>
            </TimelineHeader>
            {(alternatives ? windows : [recommended])?.map((window, index) => (
              <div className="timeline-row" key={window.start}>
                <div className="timeline-cell">
                  <div className="planner-timeline__fields">
                    <span className="planner-timeline__label">
                      <i
                        className={index === 0 ? 'window-dot window-dot--best' : 'window-dot'}
                        aria-hidden="true"
                      />
                      {index === 0
                        ? 'Recommended window'
                        : `Alternative window ${String(index).padStart(2, '0')}`}
                    </span>
                    <span className="metadata">{formatPeriod(window.start, window.end)}</span>
                    <span className={`numeric ${index === 0 ? 'clean-value' : ''}`.trim()}>
                      {formatPercent(window.clean)}
                    </span>
                    <span className="numeric">
                      <StatusBadge tone={index === 0 ? 'success' : 'info'}>
                        {index === 0 ? 'OPT' : 'ALT'}
                      </StatusBadge>
                    </span>
                  </div>
                </div>
                <TimelineTrack scale={scale}>
                  <span
                    className={`timeline-bar ${index === 0 ? 'timeline-bar--best' : 'timeline-bar--alternate'}`}
                    style={timelineSpan(scale, window)}
                    title={formatPeriod(window.start, window.end)}
                    aria-hidden="true"
                  >
                    {formatTime(window.start).replace(/:00$/, '')}–<wbr />
                    {formatTime(window.end).replace(/:00$/, '')}
                  </span>
                </TimelineTrack>
              </div>
            ))}
          </div>
        </section>
      )}
      <p className="metadata">UK time ({timeZone})</p>
    </>
  );
}
