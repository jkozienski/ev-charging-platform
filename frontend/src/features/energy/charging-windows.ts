import { dayStart, halfHourMs, hourMs, instantMs, isoInstant } from '../../lib/time';
import type { Duration } from '../../lib/time';
import type { ChargingWindow, CleanInterval, ForecastRange } from './models';

export function rankChargingWindows(
  intervals: readonly CleanInterval[],
  range: ForecastRange,
  duration: Duration,
) {
  const first = dayStart(range.startDay);
  const last = dayStart(range.endDay);
  const span = duration * hourMs;
  const scores = new Map(
    intervals.flatMap(({ start, clean }) =>
      clean === null ? [] : [[instantMs(start), clean] as const],
    ),
  );
  const windows: ChargingWindow[] = [];

  for (const start of scores.keys()) {
    const end = start + span;
    if (start < first || end > last) continue;

    let total = 0;
    let cursor = start;
    for (; cursor < end; cursor += halfHourMs) {
      const score = scores.get(cursor);
      if (score === undefined) break;
      total += score;
    }
    if (cursor === end) {
      windows.push({
        start: isoInstant(start),
        end: isoInstant(end),
        clean: total / (duration * 2),
      });
    }
  }
  return windows.sort((a, b) => b.clean - a.clean || a.start.localeCompare(b.start));
}
