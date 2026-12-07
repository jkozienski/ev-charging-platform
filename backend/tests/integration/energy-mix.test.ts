import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../../src/create-app.ts';
import { createCarbonIntensityClient } from '../../src/integrations/carbon-intensity.ts';
import { createEnergyMixService } from '../../src/services/energy-mix.ts';
import { createForecastService } from '../../src/services/forecast.ts';
import { halfHourMs } from '../../src/utils/london-time.ts';
import { generationRow } from '../fixtures/generation.ts';
import { serve } from '../fixtures/http.ts';
import { unusedReservations } from '../fixtures/unused-reservations.ts';

const url = '/api/energy-mix?startDate=2026-12-05';
const start = Date.parse('2026-12-05T00:00Z');
const defaultNow = start + 15 * halfHourMs;
const config = { ttlMs: 1000, maxStaleAgeMs: 3000 };

function makeApp(
  fetcher: typeof fetch,
  clock: () => number = () => defaultNow,
  timeoutSignal?: (ms: number) => AbortSignal,
) {
  const client = createCarbonIntensityClient({
    fetcher,
    clock,
    timeoutMs: 5000,
    sleep: async () => {},
    timeoutSignal,
  });
  return createApp({
    getEnergyMix: createEnergyMixService(createForecastService(client, config, clock)),
    findChargingWindows: async () => assert.fail('Unexpected optimizer query'),
    recommendDeparture: async () => assert.fail('Unexpected departure plan'),
    reservations: unusedReservations,
    checkDatabase: async () => assert.fail('Forecast must be independent of PostgreSQL'),
    listStations: async () => assert.fail('Forecast must be independent of PostgreSQL'),
    corsOrigins: [],
    logger: () => {},
  });
}

test('serves the frontend contract and marks stale fallback with the original retrieval time', async (context) => {
  let now = defaultNow;
  let fail = false;
  let loads = 0;
  const request = await serve(
    context,
    makeApp(
      async () => {
        loads++;
        if (fail) return new Response(null, { status: 503 });
        return Response.json({
          data: [
            generationRow(start - halfHourMs),
            generationRow(start),
            generationRow(start + 96 * halfHourMs),
          ],
        });
      },
      () => now,
    ),
  );

  const response = await request(url);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const fresh = await response.json();
  assert.deepEqual(
    fresh.days.map((day: { reportedIntervals: number }) => day.reportedIntervals),
    [1, 0, 1],
  );
  assert.equal(fresh.forecast.status, 'fresh');
  assert.equal(fresh.forecast.ageSeconds, 0);
  assert.equal(fresh.intervals[0].start, '2026-12-05T00:00:00.000Z');
  assert.deepEqual(fresh.intervals[0].mix, fresh.days[0].mix);
  assert.equal((await request(url)).status, 200);
  assert.equal(loads, 1);

  fail = true;
  now += 2000;
  const stale = await request(url);
  assert.equal(stale.status, 200);
  assert.deepEqual((await stale.json()).forecast, {
    status: 'stale',
    fetchedAt: fresh.forecast.fetchedAt,
    ageSeconds: 2,
  });
  now += 1000;
  const unavailable = await request(url);
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).code, 'FORECAST_UNAVAILABLE');
});

test('rejects missing, invalid, duplicate, historical and extra query parameters', async (context) => {
  const request = await serve(
    context,
    makeApp(async () => assert.fail('Invalid input must never fetch upstream')),
  );
  for (const path of [
    '/api/energy-mix',
    '/api/energy-mix?startDate=2026-02-31',
    '/api/energy-mix?startDate=2026-12-04',
    `${url}&startDate=2026-12-05`,
    `${url}&extra=1`,
  ]) {
    const response = await request(path);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'INVALID_FORECAST_DATE');
  }
});

test('returns a sanitized 502 when the upstream schema changes', async (context) => {
  const request = await serve(
    context,
    makeApp(async () => Response.json({ data: 'upstream details' })),
  );
  const response = await request(url);
  assert.equal(response.status, 502);
  const problem = await response.json();
  assert.equal(problem.code, 'FORECAST_BAD_GATEWAY');
  assert.doesNotMatch(JSON.stringify(problem), /upstream details/);
});

test('returns 504 when every upstream attempt times out and no data is cached', async (context) => {
  const request = await serve(
    context,
    makeApp(
      async (_input, options) => {
        options?.signal?.throwIfAborted();
        assert.fail('Expected a timed-out request');
      },
      undefined,
      () => AbortSignal.abort(new DOMException('Timed out', 'TimeoutError')),
    ),
  );
  const response = await request(url);
  assert.equal(response.status, 504);
  assert.equal((await response.json()).code, 'FORECAST_TIMEOUT');
});
