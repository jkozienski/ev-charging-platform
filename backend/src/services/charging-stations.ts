import type { createStationRepository } from '../repositories/charging-stations.ts';
import type { ChargingStation } from '../types/charging-station.ts';

export function createStationService(repository: ReturnType<typeof createStationRepository>) {
  return async function listStations(): Promise<ChargingStation[]> {
    const rows = await repository.list();
    return rows.map(
      ({ id, name, location, power_kw, connector, maintenance_start, maintenance_end }) => ({
        id,
        name,
        location,
        power: power_kw,
        connector,
        maintenance:
          maintenance_start && maintenance_end
            ? { start: maintenance_start.toISOString(), end: maintenance_end.toISOString() }
            : null,
      }),
    );
  };
}
