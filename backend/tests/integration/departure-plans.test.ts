import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApp } from '../../src/create-app.ts';
import { createDeparturePlanner } from '../../src/services/departure-planner.ts';
import { createForecastService } from '../../src/services/forecast.ts';
import { halfHourMs, hourMs } from '../../src/utils/london-time.ts';
import { completeMix } from '../fixtures/generation.ts';
import { serve } from '../fixtures/http.ts';
import { unusedReservations } from '../fixtures/unused-reservations.ts';

test('departure endpoint validates JSON, returns a plan without writing a booking, and honors conflicts on refresh', async (context) => {
  const now = Date.parse('2026-12-04T12:15:00Z');
  const clock = () => now;
  const listStations = async () => [
    {
      id: 'TEST',
      name: 'Test station',
      location: 'London',
      power: 50,
      connector: 'CCS2' as const,
      maintenance: null,
    },
  ];
  const intervals = [0, 1, 2, 3].map((index) => ({
    start: now + 15 * 60_000 + index * halfHourMs,
    end: now + 15 * 60_000 + (index + 1) * halfHourMs,
    gramsPerKWh: index < 2 ? 200 : 100,
    mix: completeMix,
  }));
  const forecast = createForecastService(
    async () => intervals,
    {
      ttlMs: hourMs,
      maxStaleAgeMs: hourMs,
    },
    clock,
  );
  let blocked = false;
  const request = await serve(
    context,
    createApp({
      logger: () => {},
      corsOrigins: [],
      checkDatabase: async () => {},
      listStations,
      reservations: unusedReservations,
      getEnergyMix: async () => assert.fail('Unexpected energy mix request'),
      findChargingWindows: async () => assert.fail('Unexpected duration request'),
      recommendDeparture: createDeparturePlanner(
        {
          listStations,
          getCarbonForecast: forecast.getForecast,
          getGenerationForecast: forecast.getForecast,
          efficiency: 0.9,
          blockingPeriods: async () =>
            blocked
              ? [
                  {
                    start: Date.parse('2026-12-04T12:30Z'),
                    end: Date.parse('2026-12-04T13:30Z'),
                  },
                ]
              : [],
        },
        clock,
      ),
    }),
  );
  const body = {
    stationId: 'TEST',
    batteryCapacityKWh: 45,
    currentSoC: 20,
    targetSoC: 80,
    departureTime: '2026-12-04T14:30:00Z',
  };
  const post = (payload: string, type = 'application/json') =>
    request('/api/charging-plans/recommendations', {
      method: 'POST',
      headers: { 'Content-Type': type },
      body: payload,
    });
  const plan = await post(JSON.stringify(body));
  assert.equal(plan.status, 200);
  assert.equal(plan.headers.get('cache-control'), 'no-store');
  assert.equal(plan.headers.get('set-cookie'), null);
  const first = await plan.json();
  assert.equal(first.earliest.start, '2026-12-04T12:30:00.000Z');
  assert.equal(first.lowestCarbon.start, '2026-12-04T13:30:00.000Z');
  assert.equal(first.savings.percent, 50);
  blocked = true;
  const next = await (await post(JSON.stringify(body))).json();
  assert.equal(next.earliest.start, first.lowestCarbon.start);
  assert.equal(next.savings, null);
  for (const payload of ['{', JSON.stringify({ ...body, targetSoC: 0 })]) {
    const invalid = await post(payload);
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).code, 'INVALID_CHARGING_PLAN');
  }
  assert.equal((await post('{}', 'text/plain')).status, 415);
  assert.equal((await post(JSON.stringify({ value: 'x'.repeat(8192) }))).status, 413);
});
