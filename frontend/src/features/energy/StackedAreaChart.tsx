import { useId } from 'react';
import { usePreferences } from '../../app/Preferences';
import { dayStart, halfHourMs, instantMs, isoInstant, localStart, shiftDay } from '../../lib/time';
import type { EnergyMixInterval, EnergySource } from './models';

interface Series {
  label: string;
  tone: string;
  sources: readonly EnergySource[];
}

interface PlotSlot {
  start: number;
  bands: Record<string, { bottom: number; top: number; share: number }>;
}

export function StackedAreaChart({
  days,
  intervals,
  series,
  start,
  end,
}: {
  days: readonly string[];
  intervals: readonly EnergyMixInterval[];
  series: readonly Series[];
  start: number;
  end: number;
}) {
  const { t, format, language } = usePreferences();
  const axisPercent = new Intl.NumberFormat(language, { style: 'percent' });
  const missingId = useId();
  const width = 794;
  const height = 220;
  const left = 54;
  const top = 14;
  const bottom = top + height;
  const x = (ms: number) => left + ((ms - start) / (end - start)) * width;
  const y = (share: number) => bottom - (Math.min(share, 100) / 100) * height;
  const mixes = new Map(intervals.map((interval) => [instantMs(interval.start), interval.mix]));
  const runs: PlotSlot[][] = [];
  let run: PlotSlot[] | undefined;
  let missing = 0;

  for (let slot = start; slot < end; slot += halfHourMs) {
    const mix = mixes.get(slot);
    if (!mix) {
      run = undefined;
      missing++;
      continue;
    }

    let total = 0;
    const bands: PlotSlot['bands'] = {};
    for (const { tone, sources } of series) {
      const share = sources.reduce((sum, source) => sum + mix[source], 0);
      bands[tone] = { bottom: total, top: total + share, share };
      total += share;
    }
    if (!run) {
      run = [];
      runs.push(run);
    }
    run.push({ start: slot, bands });
  }

  const ticks = days.flatMap((day) => {
    if (days.length > 1) {
      const midpoint = (dayStart(day) + dayStart(shiftDay(day, 1))) / 2;
      return [{ at: midpoint, label: format.formatDay(day) }];
    }
    return ['00:00', '06:00', '12:00', '18:00'].flatMap((hour) => {
      const time = localStart(day, hour);
      return time ? [{ at: instantMs(time), label: format.formatTime(time) }] : [];
    });
  });

  function bandPolygon(slots: readonly PlotSlot[], tone: string) {
    const upper: string[] = [];
    const lower: string[] = [];
    for (const slot of slots) {
      const band = slot.bands[tone];
      if (!band) continue;
      const from = x(slot.start).toFixed(2);
      const to = x(slot.start + halfHourMs).toFixed(2);
      const high = y(band.top).toFixed(2);
      const low = y(band.bottom).toFixed(2);
      upper.push(`${from},${high}`, `${to},${high}`);
      lower.push(`${from},${low}`, `${to},${low}`);
    }
    return upper.concat(lower.reverse()).join(' ');
  }

  return (
    <>
      <div className="energy-area__scroll">
        <svg
          viewBox="0 0 860 265"
          role="img"
          aria-label={t('Half-hourly stacked generation mix chart')}
          aria-describedby={missing ? missingId : undefined}
        >
          {series.map(({ tone, label }) => (
            <g key={tone} className={`source-color--${tone}`} aria-label={label}>
              {runs.map((slots) => (
                <polygon
                  key={slots[0]?.start}
                  points={bandPolygon(slots, tone)}
                  className="energy-area__band"
                />
              ))}
            </g>
          ))}
          {[0, 25, 50, 75, 100].map((share) => (
            <g key={share}>
              <line
                className="energy-area__grid"
                x1={left}
                x2={left + width}
                y1={y(share)}
                y2={y(share)}
              />
              <text x={left - 7} y={y(share) + 4} textAnchor="end">
                {axisPercent.format(share / 100)}
              </text>
            </g>
          ))}
          {days.slice(1).map((day) => (
            <line
              key={day}
              className="energy-area__separator"
              x1={x(dayStart(day))}
              x2={x(dayStart(day))}
              y1={top}
              y2={bottom}
            />
          ))}
          {ticks.map(({ at, label }) => (
            <text key={at} x={x(at)} y={bottom + 20} textAnchor={at === start ? 'start' : 'middle'}>
              {label}
            </text>
          ))}
          {runs.flatMap((slots) =>
            slots.map((slot) => (
              <rect
                key={slot.start}
                className="energy-area__interval"
                x={x(slot.start)}
                y={top}
                width={(halfHourMs / (end - start)) * width}
                height={height}
              >
                <title>
                  {[
                    format.formatTimestamp(isoInstant(slot.start)),
                    ...series.map(
                      ({ tone, label }) =>
                        `${label} ${format.formatPercent(slot.bands[tone]?.share ?? null)}`,
                    ),
                  ].join(' · ')}
                </title>
              </rect>
            )),
          )}
        </svg>
      </div>
      {missing > 0 && (
        <p id={missingId} className="metadata">
          {t('Missing forecast intervals: {count}', { count: missing })}
        </p>
      )}
    </>
  );
}
