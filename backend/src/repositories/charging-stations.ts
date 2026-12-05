import type { Pool } from 'pg';
import { rethrowDatabaseError } from '../errors/database-error.ts';
import type { Connector } from '../types/charging-station.ts';

interface StationRow {
  id: string;
  name: string;
  location: string;
  power_kw: number;
  connector: Connector;
  maintenance_start: Date | null;
  maintenance_end: Date | null;
}

export function createStationRepository(database: Pick<Pool, 'query'>) {
  return {
    async list() {
      try {
        const { rows } = await database.query<StationRow>(`
          SELECT id, name, location, power_kw, connector, maintenance_start, maintenance_end
          FROM charging_stations
          ORDER BY id
        `);
        return rows;
      } catch (error) {
        rethrowDatabaseError(error);
      }
    },
  };
}
