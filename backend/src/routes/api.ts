import { Router } from 'express';
import { stationListController } from '../controllers/charging-stations.ts';
import { healthController } from '../controllers/health.ts';
import { rejectQueryParameters } from '../middleware/validate-query.ts';
import type { ChargingStation } from '../types/charging-station.ts';

export interface ApiDependencies {
  checkDatabase: () => Promise<void>;
  listStations: () => Promise<readonly ChargingStation[]>;
}

export function createApiRouter({ checkDatabase, listStations }: ApiDependencies) {
  const router = Router();
  router.get('/health', rejectQueryParameters, healthController(checkDatabase));
  router.get('/charging-stations', rejectQueryParameters, stationListController(listStations));
  return router;
}
