import { Router } from 'express';
import { stationListController } from '../controllers/charging-stations.ts';
import { chargingWindowsController } from '../controllers/charging-windows.ts';
import { energyMixController } from '../controllers/energy-mix.ts';
import { healthController } from '../controllers/health.ts';
import { rejectQueryParameters } from '../middleware/validate-query.ts';
import type { createEnergyMixService } from '../services/energy-mix.ts';
import type { createChargingWindowService } from '../services/charging-windows.ts';
import type { ChargingStation } from '../types/charging-station.ts';

export interface ApiDependencies {
  checkDatabase: () => Promise<void>;
  listStations: () => Promise<readonly ChargingStation[]>;
  getEnergyMix: ReturnType<typeof createEnergyMixService>;
  findChargingWindows: ReturnType<typeof createChargingWindowService>;
}

export function createApiRouter({
  checkDatabase,
  listStations,
  getEnergyMix,
  findChargingWindows,
}: ApiDependencies) {
  const router = Router();
  router.get('/health', rejectQueryParameters, healthController(checkDatabase));
  router.get('/charging-stations', rejectQueryParameters, stationListController(listStations));
  router.get('/energy-mix', energyMixController(getEnergyMix));
  router.get('/charging-windows/optimal', chargingWindowsController(findChargingWindows));
  return router;
}
