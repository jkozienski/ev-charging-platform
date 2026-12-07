import { Temporal } from '@js-temporal/polyfill';
import { ForecastSourceError } from '../errors/forecast-error.ts';
import { fuels } from '../types/forecast.ts';
import type {
  CarbonForecastInterval,
  ForecastInterval,
  ForecastRange,
  Fuel,
  GenerationMix,
} from '../types/forecast.ts';
import {
  deduplicateForecastSlots,
  isForecastSlot,
  uniqueForecastSlots,
} from '../utils/forecast-intervals.ts';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalid(): never {
  throw new ForecastSourceError('bad-gateway');
}

function timestamp(value: unknown): number {
  if (typeof value !== 'string' || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) invalid();
  try {
    return Temporal.Instant.from(value).epochMilliseconds;
  } catch {
    return invalid();
  }
}

function readMix(value: unknown): GenerationMix {
  if (!Array.isArray(value)) invalid();
  const mix: Partial<GenerationMix> = {};
  for (const fuel of value as unknown[]) {
    if (!record(fuel) || typeof fuel.fuel !== 'string' || !fuels.includes(fuel.fuel as Fuel))
      invalid();
    const key = fuel.fuel as Fuel;
    const share = fuel.perc;
    if (
      mix[key] !== undefined ||
      typeof share !== 'number' ||
      !Number.isFinite(share) ||
      share < 0 ||
      share > 100
    )
      invalid();
    mix[key] = share;
  }
  if (fuels.some((fuel) => mix[fuel] === undefined)) invalid();
  // The upstream shares are independently rounded. Live rows total 99.8–100.2%.
  const total = fuels.reduce((sum, fuel) => sum + (mix[fuel] ?? 0), 0);
  if (Math.abs(total - 100) > 0.5) invalid();
  return mix as GenerationMix;
}

export function normalizeGeneration(value: unknown, range: ForecastRange): ForecastInterval[] {
  if (!record(value) || !Array.isArray(value.data)) invalid();
  const slots: ForecastInterval[] = [];
  for (const row of value.data as unknown[]) {
    if (!record(row)) invalid();
    const slot = { start: timestamp(row.from), end: timestamp(row.to) };
    if (isForecastSlot(slot, range)) slots.push({ ...slot, mix: readMix(row.generationmix) });
  }
  return uniqueForecastSlots(slots);
}

export function normalizeCarbonForecast(value: unknown, range: ForecastRange) {
  if (!record(value) || !Array.isArray(value.data)) invalid();
  const slots: CarbonForecastInterval[] = [];
  for (const row of value.data as unknown[]) {
    if (!record(row)) invalid();
    const slot = { start: timestamp(row.from), end: timestamp(row.to) };
    const forecast = record(row.intensity) ? row.intensity.forecast : undefined;
    if (
      isForecastSlot(slot, range) &&
      typeof forecast === 'number' &&
      Number.isFinite(forecast) &&
      forecast >= 0
    ) {
      slots.push({ ...slot, gramsPerKWh: forecast });
    }
  }
  return deduplicateForecastSlots(
    slots,
    (first, second) => first.gramsPerKWh !== second.gramsPerKWh,
  );
}
