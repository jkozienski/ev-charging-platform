import { createDatabasePool } from '../config/database.ts';
import { ConfigurationError, readDatabaseUrl } from '../config/environment.ts';
import { seedStations } from '../repositories/seed-stations.ts';

try {
  const pool = createDatabasePool(readDatabaseUrl(process.env, 'DATABASE_URL_DIRECT'));
  try {
    const inserted = await seedStations(pool);
    console.info(`Inserted ${inserted} charging station(s).`);
  } finally {
    await pool.end();
  }
} catch (error) {
  console.error(
    error instanceof ConfigurationError
      ? error.message
      : 'Seeding failed. Check the direct connection, role permissions, and migrations.',
  );
  process.exitCode = 1;
}
