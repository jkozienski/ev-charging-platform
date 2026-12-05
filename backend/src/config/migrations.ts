import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';

const migrationDirectory = fileURLToPath(new URL('../../migrations/', import.meta.url));

export function migrateDatabase(connectionString: string, schema = 'public') {
  return runner({
    databaseUrl: { connectionString, connectionTimeoutMillis: 10_000, enableChannelBinding: true },
    dir: migrationDirectory,
    direction: 'up',
    schema,
    migrationsTable: 'schema_migrations',
    singleTransaction: true,
    // The command reports a summary without logging driver errors or connection details.
    logger: { info: () => {}, warn: () => {}, error: () => {} },
  });
}
