import type { RequestHandler } from 'express';
import { InvalidChargingWindowQueryError } from '../errors/charging-window-error.ts';
import type { createChargingWindowService } from '../services/charging-windows.ts';

export function chargingWindowsController(
  findChargingWindows: ReturnType<typeof createChargingWindowService>,
): RequestHandler {
  return async (req, res) => {
    const { startDate, endDate, duration } = req.query;
    if (
      Object.keys(req.query).length !== 3 ||
      typeof startDate !== 'string' ||
      typeof endDate !== 'string' ||
      typeof duration !== 'string' ||
      !/^[1-6]$/.test(duration)
    ) {
      throw new InvalidChargingWindowQueryError();
    }
    res
      .set('Cache-Control', 'no-store')
      .json(await findChargingWindows(startDate, endDate, Number(duration)));
  };
}
