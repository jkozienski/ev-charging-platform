import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../../src/create-app.ts';
import { createCarbonIntensityClient } from '../../src/integrations/carbon-intensity.ts';
import { createChargingWindowService } from '../../src/services/charging-windows.ts';
import { createEnergyMixService } from '../../src/services/energy-mix.ts';
import { createForecastService } from '../../src/services/forecast.ts';
import { halfHourMs } from '../../src/utils/london-time.ts';
import { completeMix, generationRow } from '../fixtures/generation.ts';
import { serve } from '../fixtures/http.ts';
import { unusedReservations } from '../fixtures/unused-reservations.ts';

const now = Date.parse('2026-12-06T08:00Z');
const clock = () => now;
const tomorrow = Date.parse('2026-12-07T00:00Z');
const dayAfter = Date.parse('2026-12-08T00:00Z');
const prefix = '/api/charging-windows/optimal';
const both = `${prefix}?startDate=2026-12-07&endDate=2026-12-09&duration=1`;

function makeApp(fetcher: typeof fetch) {
  const client = createCarbonIntensityClient({
    fetcher,
    clock,
    timeoutMs: 5000,
    sleep: async () => {},
  });
  const forecasts = createForecastService(
    client,
    { ttlMs: 1_800_000, maxStaleAgeMs: 7_200_000 },
    clock,
  );
  return createApp({
    findChargingWindows: createChargingWindowService(forecasts, clock),
    recommendDeparture: async () => assert.fail('Unexpected departure plan'),
    getEnergyMix: createEnergyMixService(forecasts),
    reservations: unusedReservations,
    checkDatabase: async () => assert.fail('Forecast must be independent of PostgreSQL'),
    listStations: async () => assert.fail('Forecast must be independent of PostgreSQL'),
    corsOrigins: [],
    logger: () => {},
  });
}

test('returns a cross-midnight recommendation and shares the cached range with energy mix and both day filters', async (context) => {
  const clean = { ...completeMix, wind: 50, gas: 10 };
  let fetches = 0;
  const request = await serve(
    context,
    makeApp(async () => {
      fetches++;
      return Response.json({
        data: [
          generationRow(tomorrow - halfHourMs, clean),
          generationRow(tomorrow),
          generationRow(tomorrow + halfHourMs),
          generationRow(dayAfter - halfHourMs, clean),
          generationRow(dayAfter, clean),
          generationRow(dayAfter + halfHourMs),
        ],
      });
    }),
  );

  const [mix, response] = await Promise.all([
    request('/api/energy-mix?startDate=2026-12-06'),
    request(both),
  ]);
  assert.equal(mix.status, 200);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const windows = await response.json();
  const recommendation = windows[0];
  assert.equal(recommendation.start, '2026-12-07T23:30:00.000Z');
  assert.equal(recommendation.end, '2026-12-08T00:30:00.000Z');
  assert.equal(recommendation.clean, 85);
  assert.equal(recommendation.duration, 1);
  assert.equal(recommendation.rangeCoverage.expectedIntervals, 96);
  assert.equal(recommendation.rangeCoverage.reportedIntervals, 5);
  assert.equal(recommendation.rangeCoverage.complete, false);
  assert.deepEqual(recommendation.forecast, (await mix.json()).forecast);
  assert.equal(windows[1].start, '2026-12-07T00:00:00.000Z');

  for (const [from, to, start] of [
    ['2026-12-07', '2026-12-08', '2026-12-07T00:00:00.000Z'],
    ['2026-12-08', '2026-12-09', '2026-12-08T00:00:00.000Z'],
  ]) {
    const single = await request(`${prefix}?startDate=${from}&endDate=${to}&duration=1`);
    assert.equal(single.status, 200);
    const [window] = await single.json();
    assert.equal(window.start, start);
    assert.equal(window.rangeCoverage.availableRange.start, start);
  }
  assert.equal(fetches, 1);
});

test('rejects invalid parameters before accessing the forecast', async (context) => {
  const request = await serve(
    context,
    makeApp(async () => assert.fail('Invalid input must never fetch upstream')),
  );
  for (const url of [
    prefix,
    `${both}&extra=1`,
    `${both}&duration=2`,
    `${both}&startDate=2026-12-07`,
    both.replace('duration=1', 'duration=1.5'),
    both.replace('duration=1', 'duration=7'),
    both.replace('duration=1', 'duration=0'),
    both.replace('startDate=2026-12-07', 'startDate=2026-12-06'),
    both.replace('startDate=2026-12-07', 'startDate=2026-02-31'),
    both.replace('endDate=2026-12-09', 'endDate=2026-12-10'),
    both.replace('endDate=2026-12-09', 'endDate=2026-12-07'),
  ]) {
    const response = await request(url);
    assert.equal(response.status, 400, url);
    assert.equal((await response.json()).code, 'INVALID_CHARGING_WINDOW_QUERY');
  }
});

test('returns a domain error when gaps prevent a complete window', async (context) => {
  const request = await serve(
    context,
    makeApp(async () =>
      Response.json({ data: [generationRow(tomorrow), generationRow(tomorrow + 2 * halfHourMs)] }),
    ),
  );
  const response = await request(both);
  assert.equal(response.status, 422);
  assert.match(response.headers.get('content-type') ?? '', /^application\/problem\+json\b/);
  const problem = await response.json();
  assert.equal(problem.code, 'NO_CHARGING_WINDOW');
  assert.match(problem.detail, /No consecutive forecast window/);
});

test('keeps upstream unavailability distinct from a missing window', async (context) => {
  const request = await serve(
    context,
    makeApp(async () => Response.json({ data: [] })),
  );
  const response = await request(both);
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'FORECAST_UNAVAILABLE');
});
