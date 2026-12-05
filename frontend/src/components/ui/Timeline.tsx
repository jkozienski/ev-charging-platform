import type { CSSProperties, ReactNode } from 'react';
import { usePreferences } from '../../app/Preferences';
import { dayStart, hourMs, instantMs, isoInstant, shiftDay } from '../../lib/time';
import type { createFormatters } from '../../lib/time';
import type { Period } from '../../features/reservations/models';
import './timeline.css';

type TimelineResolution = 4 | 6 | 'date' | 'month';

export function makeTimeline(
  startDay: string,
  endDay: string,
  resolution: TimelineResolution,
  { formatDay, formatTime }: ReturnType<typeof createFormatters>,
) {
  const start = dayStart(startDay);
  const end = dayStart(endDay);
  const days = [];
  const ticks = [];
  const percentAt = (ms: number) => ((ms - start) / (end - start)) * 100;

  for (let day = startDay; day < endDay; day = shiftDay(day, 1)) {
    const open = dayStart(day);
    const close = dayStart(shiftDay(day, 1));
    days.push({ day, left: percentAt(open), width: percentAt(close) - percentAt(open) });

    if (typeof resolution === 'number') {
      for (let cursor = open; cursor < close; cursor += resolution * hourMs) {
        ticks.push({ left: percentAt(cursor), label: formatTime(isoInstant(cursor)) });
      }
    } else {
      const date = Number(day.slice(-2));
      ticks.push({
        left: percentAt(open),
        label:
          resolution === 'date'
            ? formatDay(day, 'weekday')
            : (date - 1) % 7 === 0
              ? String(date)
              : '',
      });
    }
  }

  return { start, end, days, ticks, percentAt };
}

export type TimelineScale = ReturnType<typeof makeTimeline>;

export function timelineSpan(scale: TimelineScale, period: Period): CSSProperties | undefined {
  const start = Math.max(scale.start, instantMs(period.start));
  const end = Math.min(scale.end, instantMs(period.end));
  if (end <= start) return undefined;
  const left = scale.percentAt(start);
  return { left: `${left}%`, width: `${scale.percentAt(end) - left}%` };
}

export function TimelineHeader({
  scale,
  label,
  dayLabel,
  children,
}: {
  scale: TimelineScale;
  label?: string;
  dayLabel?: (day: string) => string;
  children: ReactNode;
}) {
  const { format } = usePreferences();
  return (
    <div className="timeline-row timeline-head">
      <div className="timeline-cell">{children}</div>
      <div>
        <div className="timeline-days">
          {label ? (
            <span className="timeline-days__label">{label}</span>
          ) : (
            scale.days.map(({ day, width }) => (
              <span className="timeline-days__label" key={day} style={{ width: `${width}%` }}>
                {dayLabel ? dayLabel(day) : format.formatDay(day, 'weekday')}
              </span>
            ))
          )}
        </div>
        <div className="timeline-times">
          {scale.ticks.map((tick) => (
            <span key={tick.left} style={{ left: `${tick.left}%` }}>
              {tick.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TimelineTrack({ scale, children }: { scale: TimelineScale; children?: ReactNode }) {
  return (
    <div className="timeline-track">
      {scale.ticks.slice(1).map(({ left }) => (
        <span
          key={left}
          aria-hidden="true"
          className="timeline-grid-line"
          style={{ left: `${left}%` }}
        />
      ))}
      {children}
    </div>
  );
}
