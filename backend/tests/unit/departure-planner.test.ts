import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readChargingEfficiency } from '../../src/config/environment.ts';
import { ForecastSourceError } from '../../src/errors/forecast-error.ts';
import { createCarbonForecastClient } from '../../src/integrations/carbon-intensity.ts';
import { createDeparturePlanner, estimateCharging } from '../../src/services/departure-planner.ts';
import { createForecastService } from '../../src/services/forecast.ts';
import type { ForecastRange } from '../../src/types/forecast.ts';
import { halfHourMs, hourMs, isoInstant } from '../../src/utils/london-time.ts';
import { parseChargingPlan } from '../../src/validators/charging-plan-request.ts';
import { carbonRow, completeMix } from '../fixtures/generation.ts';

const now = Date.parse('2026-12-04T23:19:00Z');
const start = Date.parse('2026-12-04T23:30:00Z');
const input = {
  stationId: 'TEST-001',
  batteryCapacityKWh: 24,
  currentSoC: 0,
  targetSoC: 50,
  departureTime: '2026-12-05T02:00:00Z',
};
const request = parseChargingPlan(input);

function planner(
  readings: (number | null)[],
  options: {
    blocked?: ForecastRange[];
    now?: number;
    power?: number;
    missingGeneration?: boolean;
  } = {},
) {
  const clock = () => options.now ?? now;
  const firstSlot = (Math.floor(clock() / halfHourMs) + 1) * halfHourMs;
  const settings = { ttlMs: hourMs, maxStaleAgeMs: hourMs };
  const rows = readings.map((reading, index) => carbonRow(firstSlot + index * halfHourMs, reading));
  const carbon = createForecastService(
    createCarbonForecastClient({
      timeoutMs: 1000,
      fetcher: async (target) => {
        assert.match(String(target), /^https:\/\/api\.carbonintensity\.org\.uk\/intensity\//);
        return Response.json({ data: rows });
      },
    }),
    settings,
    clock,
  );
  const generation = createForecastService(
    async () => {
      if (options.missingGeneration) throw new ForecastSourceError('unavailable');
      return readings.map((_, index) => ({
        start: firstSlot + index * halfHourMs,
        end: firstSlot + (index + 1) * halfHourMs,
        mix: completeMix,
      }));
    },
    settings,
    clock,
  );
  return createDeparturePlanner(
    {
      listStations: async () => [
        {
          id: request.stationId,
          name: 'Test station',
          location: 'London',
          power: options.power ?? 20,
          connector: 'CCS2',
          maintenance: null,
        },
      ],
      blockingPeriods: async () => options.blocked ?? [],
      getCarbonForecast: carbon.getForecast,
      getGenerationForecast: generation.getForecast,
      efficiency: 0.8,
    },
    clock,
  );
}

test('estimates battery and grid energy, configurable efficiency, elapsed charging and whole-hour booking', () => {
  assert.equal(readChargingEfficiency({}), 0.9);
  assert.equal(readChargingEfficiency({ CHARGING_EFFICIENCY: '0.8' }), 0.8);
  assert.throws(() => readChargingEfficiency({ CHARGING_EFFICIENCY: '1.1' }));
  assert.deepEqual(estimateCharging(request, 20, 0.8), {
    powerKW: 20,
    efficiency: 0.8,
    batteryEnergyKWh: 12,
    gridEnergyKWh: 15,
    chargingHours: 0.75,
    reservationHours: 1,
  });
  assert.equal(
    estimateCharging({ ...request, batteryCapacityKWh: 60 }, 20, 0.8).reservationHours,
    2,
  );
  assert.equal(
    estimateCharging({ ...request, batteryCapacityKWh: 192 }, 20, 0.8).reservationHours,
    6,
  );
  assert.equal(
    estimateCharging({ ...request, batteryCapacityKWh: 10, targetSoC: 81 }, 3, 0.9)
      .reservationHours,
    3,
  );
  assert.throws(() => estimateCharging({ ...request, batteryCapacityKWh: 200 }, 20, 0.8), {
    code: 'CHARGING_PLAN_DURATION_UNSUPPORTED',
  });
  assert.throws(() => estimateCharging(request, 0, 0.8), {
    code: 'CHARGING_PLAN_POWER_UNAVAILABLE',
  });
});

test('scores active half-hour fractions across midnight and breaks equal emissions by earliest completion', async () => {
  const plan = await planner([300, 100, 40, 40, 40])(request);
  assert.equal(plan.earliest?.start, isoInstant(start));
  assert.equal(plan.earliest?.completeAt, '2026-12-05T00:15:00.000Z');
  assert.equal(plan.earliest?.end, '2026-12-05T00:30:00.000Z');
  assert.ok(Math.abs((plan.earliest?.averageCarbonIntensity ?? 0) - 350 / 1.5) < 1e-10);
  assert.ok(Math.abs((plan.earliest?.emissionsKg ?? 0) - 3.5) < 1e-10);
  assert.equal(plan.earliest?.timeBeforeDepartureMs, 105 * 60_000);
  assert.equal(plan.lowestCarbon?.start, '2026-12-05T00:30:00.000Z');
  assert.equal(plan.lowestCarbon?.emissionsKg, 0.6);
  assert.ok(Math.abs((plan.savings?.kg ?? 0) - 2.9) < 1e-10);
  assert.ok(Math.abs((plan.savings?.percent ?? 0) - (100 * 2.9) / 3.5) < 1e-10);
  assert.equal(plan.forecast?.coverage.complete, true);
});

test('skips overlapping windows and accepts adjacent periods including the exact departure boundary', async () => {
  const end = start + 2 * hourMs;
  const plan = await planner([20, 20, 100, 100, 0], {
    blocked: [
      { start, end: start + hourMs },
      { start: end, end: end + hourMs },
    ],
  })({ ...request, departure: end });
  assert.equal(plan.earliest?.start, isoInstant(start + hourMs));
  assert.equal(plan.earliest?.end, isoInstant(end));
  assert.equal(plan.lowestCarbon?.start, plan.earliest?.start);
  assert.equal(plan.savings, null);
});

test('reports gaps even in the reserved padding, missing forecasts, and unavailable stations separately', async () => {
  const partialCharge = { ...request, batteryCapacityKWh: 8, departure: start + hourMs };
  const gap = await planner([100, null])(partialCharge);
  assert.equal(gap.reason, 'forecast-coverage');
  assert.equal(gap.forecast?.reportedIntervals, 1);
  assert.equal(gap.earliest, null);
  await assert.rejects(planner([null, null])(partialCharge), { kind: 'unavailable' });
  const blocked = await planner([100, 100], { blocked: [{ start, end: start + hourMs }] })(
    partialCharge,
  );
  assert.equal(blocked.reason, 'no-availability');
  const short = await planner([])({ ...partialCharge, departure: start + hourMs - 1 });
  assert.equal(short.reason, 'insufficient-time');
});

test('keeps zero emissions and identical recommendations without a savings claim or invented clean share', async () => {
  const plan = await planner([0, 0, 100, 100, 100], { missingGeneration: true })(request);
  assert.equal(plan.earliest?.emissionsKg, 0);
  assert.equal(plan.earliest?.clean, null);
  assert.deepEqual(plan.lowestCarbon, plan.earliest);
  assert.equal(plan.savings, null);
});

test('uses elapsed time through a UK clock change and warns about departures past the horizon', async () => {
  const dstNow = Date.parse('2026-10-24T23:45:00Z');
  const plan = await planner([90, 100], { now: dstNow })(
    parseChargingPlan({ ...input, departureTime: '2026-10-25T01:00:00+00:00' }),
  );
  assert.equal(plan.earliest?.start, '2026-10-25T00:00:00.000Z');
  assert.equal(plan.earliest?.end, '2026-10-25T01:00:00.000Z');
  const long = await planner([200, 200])({ ...request, departure: now + 72 * hourMs });
  assert.equal(long.beyondHorizon, true);
  assert.equal(long.horizonEnd, '2026-12-06T23:00:00.000Z');
  assert.equal(long.forecast?.coverage.complete, false);
});

test('rejects invalid fields, offsetless times, unknown stations, and past departures', async () => {
  for (const fields of [
    { stationId: '' },
    { batteryCapacityKWh: 0 },
    { batteryCapacityKWh: '24' },
    { currentSoC: -1 },
    { targetSoC: 101 },
    { targetSoC: 0 },
    { departureTime: '2026-12-05T02:00' },
    { departureTime: '2026-11-31T02:00Z' },
  ])
    assert.throws(() => parseChargingPlan({ ...input, ...fields }), {
      code: 'INVALID_CHARGING_PLAN',
    });
  await assert.rejects(planner([])({ ...request, stationId: 'OTHER' }), {
    code: 'STATION_NOT_FOUND',
  });
  await assert.rejects(planner([])({ ...request, departure: now }), {
    code: 'INVALID_CHARGING_PLAN',
  });
});
