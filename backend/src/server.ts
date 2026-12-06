import { createDatabasePool } from './config/database.ts';
import {
  ConfigurationError,
  readForecastConfig,
  readServerConfig,
  readTrustedProxies,
} from './config/environment.ts';
import { createApp } from './app.ts';
import { createCarbonIntensityClient } from './integrations/carbon-intensity.ts';
import { logJson } from './middleware/logger.ts';
import { createStationRepository } from './repositories/charging-stations.ts';
import { checkDatabase } from './repositories/health.ts';
import { createReservationRepository } from './repositories/reservations.ts';
import { createStationService } from './services/charging-stations.ts';
import { createChargingWindowService } from './services/charging-windows.ts';
import { createEnergyMixService } from './services/energy-mix.ts';
import { createForecastService } from './services/forecast.ts';
import { createReservationService } from './services/reservations.ts';

function start() {
  const { port, corsOrigins, databaseUrl } = readServerConfig(process.env);
  const forecastConfig = readForecastConfig(process.env);
  const trustedProxies = readTrustedProxies(process.env);
  const forecasts = createForecastService(
    createCarbonIntensityClient(forecastConfig),
    forecastConfig,
  );
  const pool = createDatabasePool(databaseUrl);
  pool.on('error', () => logJson('error', { event: 'database.idle_connection_error' }));

  const app = createApp({
    corsOrigins,
    trustedProxies,
    secureCookies: process.env.NODE_ENV === 'production',
    checkDatabase: () => checkDatabase(pool),
    listStations: createStationService(createStationRepository(pool)),
    getEnergyMix: createEnergyMixService(forecasts),
    findChargingWindows: createChargingWindowService(forecasts),
    reservations: createReservationService(createReservationRepository(pool)),
  });
  const server = app.listen(port, () => logJson('info', { event: 'server.listening', port }));
  server.once('error', () => {
    logJson('error', { event: 'server.listen_failed', port });
    process.exitCode = 1;
    void pool.end();
  });

  function shutdown() {
    process.off('SIGINT', shutdown);
    process.off('SIGTERM', shutdown);
    server.close(() => void pool.end());
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

try {
  start();
} catch (error) {
  logJson('error', {
    event: 'server.start_failed',
    detail: error instanceof ConfigurationError ? error.message : 'Backend startup failed.',
  });
  process.exitCode = 1;
}
