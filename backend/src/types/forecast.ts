export const fuels = [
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
const cleanFuels = ['biomass', 'nuclear', 'hydro', 'wind', 'solar'] as const;
export type Fuel = (typeof fuels)[number];
export type GenerationMix = Record<Fuel, number>;

export interface ForecastRange {
  start: number;
  end: number;
}

export interface ForecastInterval extends ForecastRange {
  mix: GenerationMix;
}

export interface CarbonForecastInterval extends ForecastRange {
  gramsPerKWh: number;
}

export function cleanShare(mix: GenerationMix): number {
  return Math.min(
    100,
    cleanFuels.reduce((sum, fuel) => sum + mix[fuel], 0),
  );
}
