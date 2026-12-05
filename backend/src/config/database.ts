import { Pool } from 'pg';

export function createDatabasePool(connectionString: string) {
  return new Pool({
    connectionString,
    enableChannelBinding: true,
    max: 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    query_timeout: 5_000,
  });
}
