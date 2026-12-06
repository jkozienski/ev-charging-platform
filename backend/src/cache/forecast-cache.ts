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
  failure?: { error: ForecastSourceError; retryAt: number };
}

const failureCooldownMs = 30_000;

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

  function recover(active: CacheSlot, error: ForecastSourceError): CacheResult {
    const entry = active.entry;
    if (entry && clock() - entry.fetchedAt < maxStaleAgeMs) return { ...entry, status: 'stale' };
    throw error;
  }

  async function refresh(active: CacheSlot, range: ForecastRange): Promise<CacheResult> {
    try {
      const intervals = await load(range);
      active.entry = { intervals, fetchedAt: clock() };
      active.failure = undefined;
      return { ...active.entry, status: 'fresh' };
    } catch (error) {
      if (!(error instanceof ForecastSourceError)) throw error;
      active.failure = { error, retryAt: clock() + failureCooldownMs };
      return recover(active, error);
    }
  }

  return {
    async get(range: ForecastRange): Promise<CacheResult> {
      const key = `${range.start}/${range.end}`;
      if (slot?.key !== key) slot = { key };
      const active = slot;
      if (active.entry && clock() - active.entry.fetchedAt < ttlMs)
        return { ...active.entry, status: 'fresh' };
      if (active.pending) return active.pending;
      if (active.failure && clock() < active.failure.retryAt)
        return recover(active, active.failure.error);
      active.pending = refresh(active, range).finally(() => {
        active.pending = undefined;
      });
      return active.pending;
    },
    invalidate() {
      slot = undefined;
    },
  };
}
