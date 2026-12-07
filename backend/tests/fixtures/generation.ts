import { fuels } from '../../src/types/forecast.ts';
import type { GenerationMix } from '../../src/types/forecast.ts';
import { halfHourMs } from '../../src/utils/london-time.ts';

export const completeMix: GenerationMix = {
  wind: 30,
  nuclear: 20,
  solar: 5,
  hydro: 3,
  biomass: 7,
  gas: 30,
  coal: 0,
  imports: 4,
  other: 1,
};

export function generationRow(start: number, mix = completeMix, end = start + halfHourMs) {
  const timestamp = (time: number) => `${new Date(time).toISOString().slice(0, 16)}Z`;
  return {
    from: timestamp(start),
    to: timestamp(end),
    generationmix: fuels.map((fuel) => ({ fuel, perc: mix[fuel] })),
  };
}
export function carbonRow(start: number, forecast: number | null) {
  return {
    from: new Date(start).toISOString(),
    to: new Date(start + halfHourMs).toISOString(),
    intensity: { forecast, actual: 555 },
  };
}
