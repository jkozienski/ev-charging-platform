import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ForecastSourceError, InvalidForecastDateError } from '../../src/errors/forecast-error.ts';
import { summarizeEnergyMix } from '../../src/services/energy-mix.ts';
import { createForecastService } from '../../src/services/forecast.ts';
import {
  forecastHorizon,
  halfHourMs,
  londonDate,
  londonMidnight,
} from '../../src/utils/london-time.ts';
import { normalizeGeneration } from '../../src/validators/generation-response.ts';
import { completeMix, generationRow } from '../fixtures/generation.ts';

const start = Date.parse('2026-12-05T00:00Z');
const dayMs = 48 * halfHourMs;
const range = { start, end: start + 3 * dayMs };
const highClean = { ...completeMix, wind: 60, gas: 0 };

test('filters by absolute half-open boundaries and handles duplicates, order and invalid slot lengths', () => {
  const first = generationRow(start);
  const offsetDuplicate = {
    ...first,
    from: '2026-12-05T01:00+01:00',
    to: '2026-12-05T01:30+01:00',
    generationmix: [...first.generationmix].reverse(),
  };
  const data = [
    generationRow(start + 5 * halfHourMs),
    generationRow(start - halfHourMs, highClean),
    generationRow(start + halfHourMs),
    offsetDuplicate,
    generationRow(start + halfHourMs, highClean),
    first,
    generationRow(start + halfHourMs),
    generationRow(start + 2 * halfHourMs, highClean, start + 4 * halfHourMs),
    generationRow(start + 15 * 60_000, highClean),
    generationRow(range.end - halfHourMs),
    generationRow(range.end, highClean),
  ];
  assert.deepEqual(
    normalizeGeneration({ data }, range).map((slot) => slot.start),
    [start, start + 5 * halfHourMs, range.end - halfHourMs],
  );
});

test('reports available-only averages, coverage, internal gaps and the cleanest complete day', () => {
  const data = [
    generationRow(start - halfHourMs, highClean),
    ...Array.from({ length: 48 }, (_, index) => generationRow(start + index * halfHourMs)),
    generationRow(start + dayMs, { ...completeMix, wind: 0, gas: 60 }),
    generationRow(start + dayMs + 2 * halfHourMs, highClean),
    generationRow(start + 2 * dayMs, highClean),
  ];
  const report = summarizeEnergyMix(londonDate(start), normalizeGeneration({ data }, range));
  const [today, tomorrow, third] = report.days;
  assert.equal(today?.clean, 65);
  assert.equal(today?.coverage.complete, true);
  assert.equal(tomorrow?.clean, 65);
  assert.equal(tomorrow?.mix?.wind, 30);
  assert.equal(tomorrow?.coverage.hasGaps, true);
  assert.equal(third?.clean, 95);
  assert.equal(third?.reportedIntervals, 1);
  assert.equal(third?.expectedIntervals, 48);
  assert.deepEqual(third?.coverage, {
    complete: false,
    percent: 100 / 48,
    availableRange: { start: '2026-12-07T00:00:00.000Z', end: '2026-12-07T00:30:00.000Z' },
    hasGaps: false,
  });
  assert.equal(report.average?.wind, 1560 / 51);
  assert.equal(report.cleanestDay, '2026-12-05');
  assert.equal(report.intervals.length, 51);
});

test('distinguishes days with no data from actual zero clean energy', () => {
  const data = [
    generationRow(start, {
      wind: 0,
      nuclear: 0,
      solar: 0,
      hydro: 0,
      biomass: 0,
      gas: 100,
      coal: 0,
      imports: 0,
      other: 0,
    }),
  ];
  const report = summarizeEnergyMix(londonDate(start), normalizeGeneration({ data }, range));
  assert.equal(report.days[0]?.clean, 0);
  assert.equal(report.intervals[0]?.clean, 0);
  assert.equal(report.days[1]?.clean, null);
  assert.equal(report.days[1]?.mix, null);
  assert.equal(report.days[1]?.coverage.availableRange, null);
  assert.equal(report.days[1]?.coverage.percent, 0);
  assert.equal(report.cleanestDay, null);
});

test('excludes the previous half-hour and keeps London midnight on BST and clock-change dates', () => {
  for (const [instant, midnight, count] of [
    ['2026-03-29T12:00Z', '2026-03-29T00:00Z', 46],
    ['2026-10-25T12:00Z', '2026-10-24T23:00Z', 50],
    ['2026-06-01T23:15Z', '2026-06-01T23:00Z', 48],
  ] as const) {
    const date = londonDate(Date.parse(instant));
    const from = londonMidnight(date);
    assert.equal(from, Date.parse(midnight));
    const slots = Array.from({ length: count }, (_, index) =>
      generationRow(from + index * halfHourMs),
    );
    const normalized = normalizeGeneration(
      { data: [generationRow(from - halfHourMs, highClean), ...slots] },
      { start: from, end: londonMidnight(date.add({ days: 3 })) },
    );
    const report = summarizeEnergyMix(date, normalized);
    assert.equal(report.intervals.length, count);
    assert.equal(report.intervals[0]?.start, new Date(from).toISOString());
    assert.equal(report.days[0]?.expectedIntervals, count);
    assert.equal(report.days[0]?.reportedIntervals, count);
    assert.equal(report.days[0]?.coverage.complete, true);
  }
});

test('shares the calendar range and clips available intervals at the rolling 48-hour horizon', async () => {
  let now = start + 7 * halfHourMs + 60_000;
  const horizon = forecastHorizon(now);
  let loads = 0;
  const forecasts = createForecastService(
    async (request) => {
      loads++;
      assert.deepEqual(request, range);
      return normalizeGeneration(
        { data: [generationRow(horizon - halfHourMs), generationRow(horizon)] },
        request,
      );
    },
    { ttlMs: dayMs, maxStaleAgeMs: dayMs },
    () => now,
  );

  await assert.rejects(forecasts.getForecast('2026-12-04'), InvalidForecastDateError);
  const first = await forecasts.getForecast('2026-12-05');
  assert.deepEqual(
    first.intervals.map(({ end }) => end),
    [horizon],
  );
  now += halfHourMs;
  const later = await forecasts.getForecast();
  assert.deepEqual(
    later.intervals.map(({ end }) => end),
    [horizon, horizon + halfHourMs],
  );
  assert.equal(later.forecast.ageSeconds, 1800);
  assert.equal(loads, 1);
});

test('rejects a response with no valid data within the forecast horizon and retries after cooldown', async () => {
  let now = start + halfHourMs;
  let loads = 0;
  const forecasts = createForecastService(
    async (request) => {
      loads++;
      return normalizeGeneration(
        { data: [generationRow(loads === 1 ? forecastHorizon(now) : start)] },
        request,
      );
    },
    { ttlMs: dayMs, maxStaleAgeMs: dayMs },
    () => now,
  );
  await assert.rejects(forecasts.getForecast(), ForecastSourceError);
  await assert.rejects(forecasts.getForecast(), ForecastSourceError);
  assert.equal(loads, 1);
  now += 30_000;
  assert.equal((await forecasts.getForecast()).intervals.length, 1);
  assert.equal(loads, 2);
});
