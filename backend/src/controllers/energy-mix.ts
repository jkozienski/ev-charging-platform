import type { RequestHandler } from 'express';
import { InvalidForecastDateError } from '../errors/forecast-error.ts';
import type { createEnergyMixService } from '../services/energy-mix.ts';

export function energyMixController(
  getEnergyMix: ReturnType<typeof createEnergyMixService>,
): RequestHandler {
  return async (req, res) => {
    const { startDate } = req.query;
    if (Object.keys(req.query).length !== 1 || typeof startDate !== 'string') {
      throw new InvalidForecastDateError();
    }
    res.set('Cache-Control', 'no-store').json(await getEnergyMix(startDate));
  };
}
