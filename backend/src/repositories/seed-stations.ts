import type { Pool } from 'pg';

export async function seedStations(database: Pick<Pool, 'query'>): Promise<number> {
  const { rowCount } = await database.query(`
    INSERT INTO charging_stations (id, name, location, power_kw, connector)
    VALUES
      ('EV-001', 'EV Station 01', 'London Central', 150, 'CCS2'),
      ('EV-002', 'EV Station 02', 'Manchester City Centre', 120, 'CCS2'),
      ('EV-003', 'EV Station 03', 'Birmingham New Street', 50, 'Type 2')
    ON CONFLICT (id) DO NOTHING
  `);
  return rowCount ?? 0;
}
