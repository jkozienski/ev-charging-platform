import type { RequestHandler } from 'express';
import type { ChargingStation } from '../types/charging-station.ts';

export function stationListController(
  listStations: () => Promise<readonly ChargingStation[]>,
): RequestHandler {
  return async (_req, res) => {
    res.json(await listStations());
  };
}
