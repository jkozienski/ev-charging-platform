import { fuels } from '../types/forecast.ts';
import type { ForecastInterval, ForecastRange } from '../types/forecast.ts';
import { halfHourMs, isoInstant } from './london-time.ts';

export function isForecastSlot({ start, end }: ForecastRange, range: ForecastRange): boolean {
  return (
    start >= range.start &&
    end <= range.end &&
    end - start === halfHourMs &&
    start % halfHourMs === 0
  );
}

export function uniqueForecastSlots(intervals: readonly ForecastInterval[]): ForecastInterval[] {
  return deduplicateForecastSlots(intervals, (first, second) =>
    fuels.some((fuel) => first.mix[fuel] !== second.mix[fuel]),
  );
}

export function deduplicateForecastSlots<Slot extends ForecastRange>(
  intervals: readonly Slot[],
  conflicts: (first: Slot, second: Slot) => boolean,
): Slot[] {
  const slots = new Map<number, Slot | null>();
  for (const slot of intervals) {
    const existing = slots.get(slot.start);
    if (existing === undefined) slots.set(slot.start, slot);
    else if (existing && conflicts(existing, slot)) {
      slots.set(slot.start, null);
    }
  }
  return [...slots.values()].filter((slot) => slot !== null).sort((a, b) => a.start - b.start);
}

export function describeCoverage(range: ForecastRange, slots: readonly ForecastRange[]) {
  const reportedIntervals = slots.length;
  const expectedIntervals = (range.end - range.start) / halfHourMs;
  const first = slots[0];
  const last = slots.at(-1);
  return {
    reportedIntervals,
    expectedIntervals,
    coverage: {
      complete: reportedIntervals === expectedIntervals,
      percent: (reportedIntervals * 100) / expectedIntervals,
      availableRange:
        first && last ? { start: isoInstant(first.start), end: isoInstant(last.end) } : null,
      hasGaps: first && last ? (last.end - first.start) / halfHourMs !== reportedIntervals : false,
    },
  };
}
