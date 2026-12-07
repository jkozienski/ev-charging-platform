import { Router } from 'express';
import { stationListController } from '../controllers/charging-stations.ts';
import { chargingPlanJson, chargingPlansController } from '../controllers/charging-plans.ts';
import { chargingWindowsController } from '../controllers/charging-windows.ts';
import { energyMixController } from '../controllers/energy-mix.ts';
import { healthController } from '../controllers/health.ts';
import { reservationControllers } from '../controllers/reservations.ts';
import { createRateLimiter } from '../middleware/rate-limit.ts';
import { reservationWriteGuards } from '../middleware/reservation-write.ts';
import { rejectQueryParameters } from '../middleware/validate-query.ts';
import type { createEnergyMixService } from '../services/energy-mix.ts';
import type { createChargingWindowService } from '../services/charging-windows.ts';
import type { createDeparturePlanner } from '../services/departure-planner.ts';
import type { createReservationService } from '../services/reservations.ts';
import type { ChargingStation } from '../types/charging-station.ts';

export interface ApiDependencies {
  checkDatabase: () => Promise<void>;
  listStations: () => Promise<readonly ChargingStation[]>;
  getEnergyMix: ReturnType<typeof createEnergyMixService>;
  findChargingWindows: ReturnType<typeof createChargingWindowService>;
  recommendDeparture: ReturnType<typeof createDeparturePlanner>;
  reservations: ReturnType<typeof createReservationService>;
}

export function createApiRouter(
  {
    checkDatabase,
    listStations,
    getEnergyMix,
    findChargingWindows,
    recommendDeparture,
    reservations,
  }: ApiDependencies,
  { corsOrigins, secureCookies }: { corsOrigins: readonly string[]; secureCookies: boolean },
) {
  const router = Router();
  const bookings = reservationControllers(reservations, secureCookies);
  const writes = reservationWriteGuards(corsOrigins);
  const writeLimit = createRateLimiter('reservation-writes', 20);
  router.get('/health', rejectQueryParameters, healthController(checkDatabase));
  router.use(createRateLimiter('api', 120));
  router.get('/charging-stations', rejectQueryParameters, stationListController(listStations));
  router.get('/energy-mix', energyMixController(getEnergyMix));
  router.get('/charging-windows/optimal', chargingWindowsController(findChargingWindows));
  router.post(
    '/charging-plans/recommendations',
    rejectQueryParameters,
    chargingPlanJson,
    chargingPlansController(recommendDeparture),
  );
  router.get('/charging-stations/:id/availability', bookings.availability);
  router.get('/reservations', bookings.list);
  router.post('/reservations', writeLimit, rejectQueryParameters, ...writes, bookings.create);
  router.patch('/reservations/:id', writeLimit, rejectQueryParameters, ...writes, bookings.cancel);
  return router;
}
