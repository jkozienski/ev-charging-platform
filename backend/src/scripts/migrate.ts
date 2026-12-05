import { ConfigurationError, readDatabaseUrl } from '../config/environment.ts';
import { migrateDatabase } from '../config/migrations.ts';

try {
  const applied = await migrateDatabase(readDatabaseUrl(process.env, 'DATABASE_URL_DIRECT'));
  console.info(`Applied ${applied.length} migration(s).`);
} catch (error) {
  console.error(
    error instanceof ConfigurationError
      ? error.message
      : 'Migration failed. Check the direct connection, role permissions, and migration history.',
  );
  process.exitCode = 1;
}
