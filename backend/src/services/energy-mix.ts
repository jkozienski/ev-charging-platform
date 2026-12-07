import type { Temporal } from '@js-temporal/polyfill';
import { cleanShare, fuels } from '../types/forecast.ts';
import type { ForecastInterval, GenerationMix } from '../types/forecast.ts';
import { describeCoverage } from '../utils/forecast-intervals.ts';
import { isoInstant, londonMidnight } from '../utils/london-time.ts';
import type { createForecastService } from './forecast.ts';

function averageMix(intervals: readonly ForecastInterval[]): GenerationMix | null {
  if (!intervals.length) return null;
  return Object.fromEntries(
    fuels.map((fuel) => [
      fuel,
      intervals.reduce((sum, interval) => sum + interval.mix[fuel], 0) / intervals.length,
    ]),
  ) as GenerationMix;
}

export function summarizeEnergyMix(
  firstDay: Temporal.PlainDate,
  intervals: readonly ForecastInterval[],
) {
  const days = [0, 1, 2].map((offset) => {
    const date = firstDay.add({ days: offset });
    const start = londonMidnight(date);
    const end = londonMidnight(date.add({ days: 1 }));
    const available = intervals.filter((slot) => slot.start >= start && slot.end <= end);
    const mix = averageMix(available);
    return {
      day: date.toString(),
      mix,
      clean: mix ? cleanShare(mix) : null,
      ...describeCoverage({ start, end }, available),
    };
  });

  const cleanest = days.reduce<(typeof days)[number] | undefined>((best, day) => {
    if (!day.coverage.complete || day.clean === null) return best;
    return day.clean > (best?.clean ?? -1) ? day : best;
  }, undefined);

  return {
    days,
    average: averageMix(intervals),
    cleanestDay: cleanest?.day ?? null,
    intervals: intervals.map(({ start, mix }) => ({
      start: isoInstant(start),
      clean: cleanShare(mix),
      mix,
    })),
  };
}

export function createEnergyMixService({
  getForecast,
}: Pick<ReturnType<typeof createForecastService<ForecastInterval>>, 'getForecast'>) {
  return async function getEnergyMix(startDate: string) {
    const { day, intervals, forecast } = await getForecast(startDate);
    return { ...summarizeEnergyMix(day, intervals), forecast };
  };
}
