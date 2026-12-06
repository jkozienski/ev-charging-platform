import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createForecastCache } from '../../src/cache/forecast-cache.ts';
import { ForecastSourceError } from '../../src/errors/forecast-error.ts';
import { halfHourMs } from '../../src/utils/london-time.ts';
import { completeMix } from '../fixtures/generation.ts';

const range = { start: 0, end: halfHourMs };
const nextRange = { start: halfHourMs, end: 2 * halfHourMs };
const intervals = [{ ...range, mix: completeMix }];
const config = { ttlMs: 1000, maxStaleAgeMs: 3000 };

test('cache coalesces misses and expired requests, with normalized keys and explicit invalidation', async () => {
  let time = 0;
  let loads = 0;
  let pending = Promise.withResolvers<typeof intervals>();
  const cache = createForecastCache(
    () => {
      loads++;
      return pending.promise;
    },
    config,
    () => time,
  );
  const first = cache.get(range);
  const second = cache.get({ ...range });
  assert.equal(loads, 1);
  time = 100;
  pending.resolve(intervals);
  assert.deepEqual(await first, await second);
  assert.equal((await cache.get(range)).fetchedAt, 100);
  time = 1099;
  assert.equal((await cache.get(range)).status, 'fresh');
  assert.equal(loads, 1);

  time = 1100;
  pending = Promise.withResolvers();
  const expired = Promise.all([cache.get(range), cache.get(range)]);
  assert.equal(loads, 2);
  pending.resolve(intervals);
  assert.equal((await expired)[0].fetchedAt, 1100);

  cache.invalidate();
  assert.equal((await cache.get(range)).status, 'fresh');
  assert.equal(loads, 3);
});

test('cools down failed refreshes without extending stale lifetime or sharing the failure across dates', async () => {
  let time = 0;
  let calls = 0;
  const outage = new ForecastSourceError('unavailable');
  const cache = createForecastCache(
    async () => {
      calls++;
      if (calls !== 1) throw outage;
      return intervals;
    },
    config,
    () => time,
  );

  await cache.get(range);
  time = 2000;
  assert.deepEqual(await cache.get(range), { intervals, fetchedAt: 0, status: 'stale' });
  assert.deepEqual(await cache.get(range), { intervals, fetchedAt: 0, status: 'stale' });
  time = 3000;
  await assert.rejects(cache.get(range), outage);
  await assert.rejects(cache.get(nextRange), outage);
  await assert.rejects(cache.get(nextRange), outage);
  assert.equal(calls, 3);
  time = 33_000;
  await assert.rejects(cache.get(nextRange), outage);
  assert.equal(calls, 4);
});

test('a late response for the previous range cannot populate the current cache', async () => {
  const yesterday = Promise.withResolvers<typeof intervals>();
  const today = [{ ...nextRange, mix: completeMix }];
  let todayLoads = 0;
  const cache = createForecastCache(
    async ({ start }) => {
      if (start === range.start) return yesterday.promise;
      todayLoads++;
      return today;
    },
    config,
    () => 0,
  );

  const pending = cache.get(range);
  await cache.get(nextRange);
  yesterday.resolve(intervals);
  await pending;
  assert.deepEqual((await cache.get(nextRange)).intervals, today);
  assert.equal(todayLoads, 1);
});
