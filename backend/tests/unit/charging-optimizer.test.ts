import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  InvalidChargingWindowQueryError,
  NoChargingWindowError,
} from '../../src/errors/charging-window-error.ts';
import { optimizeCharging } from '../../src/services/charging-optimizer.ts';
import { halfHourMs, londonDate, londonMidnight } from '../../src/utils/london-time.ts';
import { completeMix } from '../fixtures/generation.ts';

const start = Date.parse('2026-12-06T00:00Z');
const range = { start, end: start + 96 * halfHourMs };

function slot(index: number, clean = 65, origin = start) {
  return {
    start: origin + index * halfHourMs,
    end: origin + (index + 1) * halfHourMs,
    mix: { ...completeMix, wind: clean - 35, gas: 95 - clean },
  };
}

for (const duration of [1, 2, 3, 4, 5, 6]) {
  test(`finds the optimal ${duration}h window at the start of the forecast`, () => {
    const data = Array.from({ length: 14 }, (_, index) =>
      slot(index, index < duration * 2 ? 80 : 40),
    );
    assert.deepEqual(optimizeCharging(data, duration, range).windows[0], {
      start,
      end: start + duration * 2 * halfHourMs,
      clean: 80,
    });
  });
}

test('finds the best window at the end of partial data and averages all five clean fuels', () => {
  const data = [slot(0, 40), slot(1, 40), slot(50, 65), slot(51, 79)];
  const { windows, coverage, reportedIntervals, expectedIntervals } = optimizeCharging(
    data,
    1,
    range,
  );
  assert.deepEqual(windows[0], { start: data[2]?.start, end: data[3]?.end, clean: 72 });
  assert.equal(coverage.complete, false);
  assert.equal(coverage.hasGaps, true);
  assert.equal(reportedIntervals, 4);
  assert.equal(expectedIntervals, 96);
});

test('accepts a window across midnight and rejects intervals before or after the allowed dates', () => {
  const data = [slot(-1, 95), slot(0, 40), slot(47, 85), slot(48, 85), slot(95, 40), slot(96, 95)];
  const { windows, reportedIntervals } = optimizeCharging(data, 1, range);
  assert.deepEqual(windows, [{ start: data[2]?.start, end: data[3]?.end, clean: 85 }]);
  assert.equal(reportedIntervals, 4);
});

test('ranks equal decimal scores by earliest start and keeps up to four non-overlapping options', () => {
  const data = Array.from({ length: 10 }, (_, index) => slot(index, index % 2 === 0 ? 70.1 : 39.9));
  const { windows } = optimizeCharging(data, 1, range);
  assert.deepEqual(
    windows.map(({ start }) => start),
    [0, 2, 4, 6].map((index) => slot(index).start),
  );
  assert.ok(windows.every(({ clean }) => clean === 55));
});

test('allows an exactly fitting window ending at exclusive midnight', () => {
  const { windows } = optimizeCharging([slot(94), slot(95)], 1, range);
  assert.deepEqual(windows, [{ start: slot(94).start, end: range.end, clean: 65 }]);
});

test('does not bridge a missing slot and ignores incorrectly spaced or sized intervals', () => {
  const data = [
    slot(0, 90),
    slot(2, 90),
    slot(4.5, 90),
    { ...slot(5, 90), end: slot(6).end },
    slot(7, 45),
    slot(8, 45),
  ];
  const { windows, reportedIntervals } = optimizeCharging(data, 1, range);
  assert.deepEqual(windows, [{ start: slot(7).start, end: slot(8).end, clean: 45 }]);
  assert.equal(reportedIntervals, 4);
});

test('deduplicates identical slots and treats conflicting duplicates as a gap', () => {
  const { windows, reportedIntervals } = optimizeCharging([slot(1), slot(0), slot(1)], 1, range);
  assert.deepEqual(windows, [{ start, end: start + 2 * halfHourMs, clean: 65 }]);
  assert.equal(reportedIntervals, 2);
  assert.throws(
    () => optimizeCharging([slot(0), slot(1), slot(1, 50), slot(2)], 1, range),
    NoChargingWindowError,
  );
});

test('reports no window for an empty forecast or insufficient consecutive slots', () => {
  for (const data of [[], [slot(0)], [slot(0), slot(2)]]) {
    assert.throws(() => optimizeCharging(data, 1, range), NoChargingWindowError);
  }
});

test('rejects invalid durations in the domain algorithm', () => {
  for (const duration of [0, 7, 1.5, Infinity, NaN]) {
    assert.throws(() => optimizeCharging([], duration, range), InvalidChargingWindowQueryError);
  }
});

test('counts elapsed hours on both GMT/BST transitions', () => {
  for (const [instant, expectedSlots] of [
    ['2026-03-29T00:30Z', 46],
    ['2026-10-25T00:30Z', 50],
  ] as const) {
    const first = Date.parse(instant);
    const date = londonDate(first);
    const { windows, expectedIntervals } = optimizeCharging(
      [slot(0, 65, first), slot(1, 65, first)],
      1,
      {
        start: londonMidnight(date),
        end: londonMidnight(date.add({ days: 1 })),
      },
    );
    assert.equal(expectedIntervals, expectedSlots);
    assert.deepEqual(windows, [{ start: first, end: first + 2 * halfHourMs, clean: 65 }]);
  }
});
