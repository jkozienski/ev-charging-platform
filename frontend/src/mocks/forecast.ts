import { rankChargingWindows } from '../features/energy/charging-windows';
import { cleanShare, sources } from '../features/energy/models';
import type {
  ChargingWindow,
  DayMix,
  EnergyMixReport,
  ForecastRange,
  GenerationMix,
} from '../features/energy/models';
import { overlaps } from '../features/reservations/models';
import { dayStart, halfHourMs, instantMs, isoInstant, localFields, shiftDay } from '../lib/time';
import type { Duration } from '../lib/time';

interface Interval {
  start: number;
  mix: GenerationMix | null;
}

function mockMix(day: number, hour: number): GenerationMix {
  let clean: number;
  if (day === 1) {
    clean = hour >= 2 && hour < 5 ? 86.2 : hour >= 23 ? 83 : 73 + 5 * Math.cos((hour - 13) / 5);
  } else if (day === 2) {
    clean = hour < 2 ? 82 : 71 + 6 * Math.cos((hour - 12) / 5);
  } else {
    clean = 64.8 + 4 * Math.cos((hour - 12) / 4);
  }

  const solar = Math.max(0, 25 * Math.sin(((hour - 6) * Math.PI) / 12));
  const nuclear = 14.4;
  const hydro = 2.5;
  const biomass = 4;
  const coal = 0.9;
  const imports = 4.8;
  const other = 1.5;
  return {
    wind: clean - solar - nuclear - hydro - biomass,
    nuclear,
    solar,
    hydro,
    biomass,
    gas: 100 - clean - coal - imports - other,
    coal,
    imports,
    other,
  };
}

function buildForecast(firstDay: string) {
  return Array.from({ length: 3 }, (_, index) => {
    const day = shiftDay(firstDay, index);
    const start = dayStart(day);
    const end = dayStart(shiftDay(day, 1));
    const intervals: Interval[] = [];

    for (let cursor = start; cursor < end; cursor += halfHourMs) {
      const { time } = localFields(cursor);
      const hour = Number(time.slice(0, 2)) + Number(time.slice(3)) / 60;
      intervals.push({
        start: cursor,
        mix: index === 0 && hour === 22.5 ? null : mockMix(index, hour),
      });
    }

    return { day, intervals };
  });
}

function averageMix(intervals: readonly GenerationMix[]): GenerationMix | null {
  if (intervals.length === 0) return null;

  const total: GenerationMix = {
    wind: 0,
    nuclear: 0,
    solar: 0,
    hydro: 0,
    biomass: 0,
    gas: 0,
    coal: 0,
    imports: 0,
    other: 0,
  };
  for (const mix of intervals) {
    for (const source of sources) total[source] += mix[source];
  }
  for (const source of sources) total[source] /= intervals.length;
  return total;
}

function forecastIntervals(forecast: ReturnType<typeof buildForecast>) {
  return forecast.flatMap(({ intervals }) =>
    intervals.map(({ start, mix }) => ({
      start: isoInstant(start),
      clean: mix ? cleanShare(mix) : null,
      mix,
    })),
  );
}

export function getMockMix(firstDay: string): EnergyMixReport {
  const forecast = buildForecast(firstDay);
  const reported = forecast.flatMap(({ intervals }) =>
    intervals.flatMap(({ mix }) => (mix ? [mix] : [])),
  );
  const days: DayMix[] = forecast.map(({ day, intervals }) => {
    const mixes = intervals.flatMap(({ mix }) => (mix ? [mix] : []));
    const mix = averageMix(mixes);
    return {
      day,
      mix,
      clean: mix ? cleanShare(mix) : null,
      reportedIntervals: mixes.length,
      expectedIntervals: intervals.length,
    };
  });
  const cleanest = days.reduce<DayMix | null>((best, day) => {
    if (day.clean === null || day.reportedIntervals !== day.expectedIntervals) return best;
    return best?.clean != null && best.clean >= day.clean ? best : day;
  }, null);

  return {
    days,
    average: averageMix(reported),
    cleanestDay: cleanest?.day ?? null,
    intervals: forecastIntervals(forecast),
  };
}

function averageClean(intervals: readonly Interval[], start: number, end: number) {
  let coverage = 0;
  let total = 0;

  for (const interval of intervals) {
    if (interval.start >= end) break;
    const duration = Math.min(end, interval.start + halfHourMs) - Math.max(start, interval.start);
    if (duration <= 0) continue;
    if (!interval.mix) return null;
    coverage += duration;
    total += cleanShare(interval.mix) * duration;
  }

  return coverage === end - start && coverage > 0 ? total / coverage : null;
}

export function estimateMockClean(firstDay: string, start: string, end: string) {
  const intervals = buildForecast(firstDay).flatMap((day) => day.intervals);
  return averageClean(intervals, instantMs(start), instantMs(end));
}

export function findMockWindows(
  firstDay: string,
  range: ForecastRange,
  duration: Duration,
): ChargingWindow[] {
  const chosen: ChargingWindow[] = [];
  for (const window of rankChargingWindows(
    forecastIntervals(buildForecast(firstDay)),
    range,
    duration,
  )) {
    if (chosen.some((other) => overlaps(other, window))) continue;
    chosen.push(window);
    if (chosen.length === 4) break;
  }
  return chosen;
}
