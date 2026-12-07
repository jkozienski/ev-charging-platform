import type { Duration } from '../../lib/time';

export const sources = [
  'wind',
  'nuclear',
  'solar',
  'hydro',
  'biomass',
  'gas',
  'coal',
  'imports',
  'other',
] as const;
export type EnergySource = (typeof sources)[number];
export type GenerationMix = Record<EnergySource, number>;

export const cleanSources = ['wind', 'nuclear', 'solar', 'hydro', 'biomass'] as const;

export interface DayMix {
  day: string;
  mix: GenerationMix | null;
  clean: number | null;
  reportedIntervals: number;
  expectedIntervals: number;
  coverage?: ForecastCoverage;
}

export interface ForecastCoverage {
  complete: boolean;
  percent: number;
  availableRange: { start: string; end: string } | null;
  hasGaps: boolean;
}

export interface ForecastFreshness {
  status: 'fresh' | 'stale';
  fetchedAt: string;
  ageSeconds: number;
}

export interface EnergyMixReport {
  days: readonly DayMix[];
  average: GenerationMix | null;
  cleanestDay: string | null;
  intervals: readonly EnergyMixInterval[];
  forecast?: ForecastFreshness;
}

export interface CleanInterval {
  start: string;
  clean: number | null;
}

export interface EnergyMixInterval extends CleanInterval {
  mix?: GenerationMix | null;
}

export interface ChargingWindow {
  start: string;
  end: string;
  clean: number;
  duration?: Duration;
  forecast?: ForecastFreshness;
  rangeCoverage?: ForecastCoverage & {
    startDate: string;
    endDate: string;
    reportedIntervals: number;
    expectedIntervals: number;
  };
}

export interface ForecastRange {
  startDay: string;
  endDay: string;
}

export function cleanShare(mix: GenerationMix) {
  return cleanSources.reduce((sum, source) => sum + mix[source], 0);
}
