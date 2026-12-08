import type { Express } from 'express';
import { createDatabasePool } from './config/database.ts';
import {
  ConfigurationError,
  readChargingEfficiency,
  readForecastConfig,
  readServerConfig,
  readTrustedProxies,
} from './config/environment.ts';
import { createApp } from './create-app.ts';
import {
  createCarbonForecastClient,
  createCarbonIntensityClient,
} from './integrations/carbon-intensity.ts';
import { logJson } from './middleware/logger.ts';
import { createStationRepository } from './repositories/charging-stations.ts';
import { checkDatabase } from './repositories/health.ts';
import { createReservationRepository } from './repositories/reservations.ts';
import { createStationService } from './services/charging-stations.ts';
import { createChargingWindowService } from './services/charging-windows.ts';
import { createDeparturePlanner } from './services/departure-planner.ts';
import { createEnergyMixService } from './services/energy-mix.ts';
import { createForecastService } from './services/forecast.ts';
import { createReservationService } from './services/reservations.ts';

export function createRuntime(env: NodeJS.ProcessEnv, expressApp?: Express) {
  const { port, corsOrigins, databaseUrl } = readServerConfig(env);
  const forecastConfig = readForecastConfig(env);
  const efficiency = readChargingEfficiency(env);
  const trustedProxies = readTrustedProxies(env);
  const forecasts = createForecastService(
    createCarbonIntensityClient(forecastConfig),
    forecastConfig,
  );
  const carbon = createForecastService(createCarbonForecastClient(forecastConfig), forecastConfig);
  const pool = createDatabasePool(databaseUrl);
  pool.on('error', () => logJson('error', { event: 'database.idle_connection_error' }));
  const listStations = createStationService(createStationRepository(pool));
  const reservationRepository = createReservationRepository(pool);

  const app = createApp(
    {
      corsOrigins,
      trustedProxies,
      secureCookies: env.NODE_ENV === 'production',
      checkDatabase: () => checkDatabase(pool),
      listStations,
      getEnergyMix: createEnergyMixService(forecasts),
      findChargingWindows: createChargingWindowService(forecasts),
      reservations: createReservationService(reservationRepository, Date.now, forecasts),
      recommendDeparture: createDeparturePlanner({
        listStations,
        blockingPeriods: reservationRepository.blockingPeriods,
        getCarbonForecast: carbon.getForecast,
        getGenerationForecast: forecasts.getForecast,
        efficiency,
      }),
    },
    expressApp,
  );
  return { app, pool, port };
}

export function logStartupError(error: unknown) {
  logJson('error', {
    event: 'server.start_failed',
    detail: error instanceof ConfigurationError ? error.message : 'Backend startup failed.',
  });
}
