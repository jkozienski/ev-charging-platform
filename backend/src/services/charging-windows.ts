import { InvalidChargingWindowQueryError } from '../errors/charging-window-error.ts';
import { isoInstant, londonDate, londonMidnight } from '../utils/london-time.ts';
import { isChargingDuration } from '../types/charging-duration.ts';
import type { ForecastInterval } from '../types/forecast.ts';
import { optimizeCharging } from './charging-optimizer.ts';
import type { createForecastService } from './forecast.ts';

export function createChargingWindowService(
  { getForecast }: Pick<ReturnType<typeof createForecastService<ForecastInterval>>, 'getForecast'>,
  clock: () => number = Date.now,
) {
  return async function findChargingWindows(startDate: string, endDate: string, duration: number) {
    const now = clock();
    const today = londonDate(now);
    const days = [1, 2, 3].map((offset) => today.add({ days: offset }));
    const start = days.find((day) => day.toString() === startDate);
    const end = days.find((day) => day.toString() === endDate);
    if (!isChargingDuration(duration) || !start || !end || startDate >= endDate) {
      throw new InvalidChargingWindowQueryError();
    }

    const { intervals, forecast } = await getForecast(today.toString(), now);
    const { windows, coverage, reportedIntervals, expectedIntervals } = optimizeCharging(
      intervals,
      duration,
      {
        start: londonMidnight(start),
        end: londonMidnight(end),
      },
    );
    return windows.map(({ start, end, clean }) => ({
      start: isoInstant(start),
      end: isoInstant(end),
      duration,
      clean,
      forecast,
      rangeCoverage: { startDate, endDate, reportedIntervals, expectedIntervals, ...coverage },
    }));
  };
}
