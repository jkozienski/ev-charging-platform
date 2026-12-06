import {
  InvalidChargingWindowQueryError,
  NoChargingWindowError,
} from '../errors/charging-window-error.ts';
import { cleanShare } from '../types/forecast.ts';
import type { ForecastInterval, ForecastRange } from '../types/forecast.ts';
import {
  describeCoverage,
  isForecastSlot,
  uniqueForecastSlots,
} from '../utils/forecast-intervals.ts';

const maxOptions = 4;
// Integer sums avoid floating-point tie drift as the window advances.
const scoreScale = 1_000_000_000;

interface ScoredWindow extends ForecastRange {
  score: number;
}

export function isChargingDuration(hours: number): boolean {
  return Number.isInteger(hours) && hours >= 1 && hours <= 6;
}

export function optimizeCharging(
  intervals: readonly ForecastInterval[],
  duration: number,
  range: ForecastRange,
) {
  if (!isChargingDuration(duration)) throw new InvalidChargingWindowQueryError();
  const available = uniqueForecastSlots(intervals.filter((slot) => isForecastSlot(slot, range)));
  const slots = available.map((slot) => ({
    ...slot,
    score: Math.round(cleanShare(slot.mix) * scoreScale),
  }));
  const requiredSlots = duration * 2;
  const candidates: ScoredWindow[] = [];
  let consecutive = 0;
  let total = 0;
  let previousEnd: number | undefined;

  for (const [index, slot] of slots.entries()) {
    if (slot.start !== previousEnd) {
      consecutive = 0;
      total = 0;
    }
    previousEnd = slot.end;
    consecutive++;
    total += slot.score;
    const first = slots[index - requiredSlots + 1];
    if (consecutive < requiredSlots || !first) continue;

    candidates.push({ start: first.start, end: slot.end, score: total });
    total -= first.score;
  }

  if (!candidates.length) throw new NoChargingWindowError();
  candidates.sort((a, b) => b.score - a.score || a.start - b.start);

  const chosen: ScoredWindow[] = [];
  for (const window of candidates) {
    if (chosen.some((other) => other.start < window.end && window.start < other.end)) continue;
    chosen.push(window);
    if (chosen.length === maxOptions) break;
  }

  return {
    windows: chosen.map(({ start, end, score }) => ({
      start,
      end,
      clean: score / scoreScale / requiredSlots,
    })),
    ...describeCoverage(range, available),
  };
}
