import { ForecastSourceError } from '../errors/forecast-error.ts';
import type { ForecastInterval, ForecastRange } from '../types/forecast.ts';

interface ForecastEntry {
  intervals: readonly ForecastInterval[];
  fetchedAt: number;
}

interface CacheResult extends ForecastEntry {
  status: 'fresh' | 'stale';
}

interface CacheSlot {
  key: string;
  entry?: ForecastEntry;
  pending?: Promise<CacheResult>;
}

export interface ForecastCacheOptions {
  ttlMs: number;
  maxStaleAgeMs: number;
}

export function createForecastCache(
  load: (range: ForecastRange) => Promise<readonly ForecastInterval[]>,
  { ttlMs, maxStaleAgeMs }: ForecastCacheOptions,
  clock: () => number = Date.now,
) {
  let slot: CacheSlot | undefined;

  async function refresh(active: CacheSlot, range: ForecastRange): Promise<CacheResult> {
    try {
      const intervals = await load(range);
      active.entry = { intervals, fetchedAt: clock() };
      return { ...active.entry, status: 'fresh' };
    } catch (error) {
      const entry = active.entry;
      if (
        error instanceof ForecastSourceError &&
        entry &&
        clock() - entry.fetchedAt < maxStaleAgeMs
      ) {
        return { ...entry, status: 'stale' };
      }
      throw error;
    }
  }

  return {
    async get(range: ForecastRange): Promise<CacheResult> {
      const key = `${range.start}/${range.end}`;
      if (slot?.key !== key) slot = { key };
      const active = slot;
      if (active.entry && clock() - active.entry.fetchedAt < ttlMs)
        return { ...active.entry, status: 'fresh' };
      active.pending ??= refresh(active, range).finally(() => {
        active.pending = undefined;
      });
      return active.pending;
    },
    invalidate() {
      slot = undefined;
    },
  };
}
