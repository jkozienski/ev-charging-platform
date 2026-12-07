import { createForecastCache } from '../cache/forecast-cache.ts';
import type { ForecastCacheOptions } from '../cache/forecast-cache.ts';
import { ForecastSourceError, InvalidForecastDateError } from '../errors/forecast-error.ts';
import type { ForecastInterval, ForecastRange } from '../types/forecast.ts';
import { forecastHorizon, isoInstant, londonDate, londonMidnight } from '../utils/london-time.ts';

export function createForecastService<Slot extends ForecastRange = ForecastInterval>(
  fetchIntervals: (range: ForecastRange) => Promise<readonly Slot[]>,
  options: ForecastCacheOptions,
  clock: () => number = Date.now,
) {
  const cache = createForecastCache(
    async (range) => {
      const intervals = await fetchIntervals(range);
      if (!intervals.some(({ end }) => end <= forecastHorizon(clock()))) {
        throw new ForecastSourceError('unavailable');
      }
      return intervals;
    },
    options,
    clock,
  );

  return {
    async getForecast(startDate?: string, now = clock()) {
      const day = londonDate(now);
      if (startDate !== undefined && startDate !== day.toString())
        throw new InvalidForecastDateError();

      const start = londonMidnight(day);
      const end = londonMidnight(day.add({ days: 3 }));
      const result = await cache.get({ start, end });
      const horizon = forecastHorizon(now);
      const intervals = result.intervals.filter((slot) => slot.end <= horizon);
      if (!intervals.length) throw new ForecastSourceError('unavailable');
      return {
        day,
        intervals,
        forecast: {
          status: result.status,
          fetchedAt: isoInstant(result.fetchedAt),
          ageSeconds: Math.floor(Math.max(0, clock() - result.fetchedAt) / 1000),
        },
      };
    },
    invalidate: cache.invalidate,
  };
}
