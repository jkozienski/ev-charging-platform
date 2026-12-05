import type { Pool } from 'pg';
import { DatabaseUnavailableError } from '../errors/database-error.ts';

export async function checkDatabase(database: Pick<Pool, 'query'>): Promise<void> {
  try {
    await database.query('SELECT 1');
  } catch (error) {
    throw new DatabaseUnavailableError('Database unavailable.', { cause: error });
  }
}
