import type { Pool, QueryResultRow } from 'pg';
import { rethrowDatabaseError } from '../errors/database-error.ts';
import { ReservationError } from '../errors/reservation-error.ts';
import type {
  Availability,
  Booking,
  BookingPeriod,
  Reservation,
  ReservationScope,
} from '../types/reservation.ts';

interface ReservationRow {
  id: string;
  station_id: string;
  starts_at: Date;
  ends_at: Date;
  duration_hours: number;
  clean_percentage: string | null;
  cancelled_at: Date | null;
  owned: boolean;
}

function toReservation(row: ReservationRow): Reservation {
  return {
    id: row.id,
    stationId: row.station_id,
    start: row.starts_at.toISOString(),
    end: row.ends_at.toISOString(),
    duration: row.duration_hours,
    clean: row.owned && row.clean_percentage !== null ? Number(row.clean_percentage) : null,
    owner: row.owned ? 'self' : 'other',
    cancelled: row.cancelled_at !== null,
  };
}

// $1 is the station ID and $2/$3 are the requested period in both queries.
const maintenanceOverlaps = `s.maintenance_start IS NOT NULL AND
  tstzrange(s.maintenance_start, s.maintenance_end, '[)') && tstzrange($2, $3, '[)')`;
const reservationOverlaps = `r.cancelled_at IS NULL
  AND tstzrange(r.starts_at, r.ends_at, '[)') && tstzrange($2, $3, '[)')`;

export async function retryRolledBackWrite<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    // PostgreSQL guarantees that these errors rolled back the failed statement.
    if (
      error instanceof Error &&
      'code' in error &&
      (error.code === '40P01' || error.code === '40001')
    )
      return write();
    throw error;
  }
}

export function createReservationRepository(database: Pick<Pool, 'query'>) {
  async function query<Row extends QueryResultRow>(
    sql: string,
    values: unknown[],
    retryWrite = false,
  ) {
    try {
      return await (retryWrite
        ? retryRolledBackWrite(() => database.query<Row>(sql, values))
        : database.query<Row>(sql, values));
    } catch (error) {
      if (error instanceof Error && 'code' in error && 'constraint' in error) {
        if (error.code === '23P01' && error.constraint === 'reservations_no_overlap') {
          throw new ReservationError('conflict', { cause: error });
        }
        if (error.code === '23503' && error.constraint === 'reservations_station_id_fkey') {
          throw new ReservationError('station-not-found', { cause: error });
        }
      }
      rethrowDatabaseError(error);
    }
  }

  return {
    async hasSession(hash: Buffer) {
      const { rowCount } = await query(
        `SELECT 1 FROM reservation_sessions WHERE token_hash = $1 AND expires_at > statement_timestamp()`,
        [hash],
      );
      return rowCount === 1;
    },

    async list(scope: ReservationScope, ownerHash: Buffer | null) {
      const { rows } = await query<ReservationRow>(
        `
        SELECT r.id, r.station_id, r.starts_at, r.ends_at, r.duration_hours, r.clean_percentage,
          r.cancelled_at, session.token_hash IS NOT NULL AS owned
        FROM reservations r
        LEFT JOIN reservation_sessions session
          ON session.token_hash = $1 AND session.token_hash = r.owner_token_hash
          AND session.expires_at > statement_timestamp()
        WHERE session.token_hash IS NOT NULL OR ($2 = 'schedule' AND r.cancelled_at IS NULL)
        ORDER BY r.starts_at, r.id
      `,
        [ownerHash, scope],
      );
      return rows.map(toReservation);
    },

    async availability({ stationId, start, end }: BookingPeriod) {
      const { rows } = await query<{ availability: Availability }>(
        `
        SELECT CASE
          WHEN ${maintenanceOverlaps} THEN 'unavailable'
          WHEN EXISTS (
            SELECT 1 FROM reservations r WHERE r.station_id = s.id AND ${reservationOverlaps}
          ) THEN 'occupied'
          ELSE 'available'
        END AS availability
        FROM charging_stations s WHERE s.id = $1
      `,
        [stationId, new Date(start), new Date(end)],
      );
      return rows[0]?.availability;
    },

    async blockingPeriods({ stationId, start, end }: BookingPeriod) {
      const { rows } = await query<{ starts_at: Date; ends_at: Date }>(
        `SELECT r.starts_at, r.ends_at FROM reservations r
          WHERE r.station_id = $1 AND ${reservationOverlaps}
          UNION ALL
          SELECT s.maintenance_start, s.maintenance_end FROM charging_stations s
          WHERE s.id = $1 AND ${maintenanceOverlaps}`,
        [stationId, new Date(start), new Date(end)],
      );
      return rows.map(({ starts_at, ends_at }) => ({
        start: starts_at.getTime(),
        end: ends_at.getTime(),
      }));
    },

    async create(
      { stationId, start, end, duration }: Booking,
      ownerHash: Buffer,
      newSession: boolean,
      clean: number | null,
    ) {
      type Failure = 'station-not-found' | 'unavailable' | 'invalid';
      type Entry = ReservationRow & { failure: null };
      const { rows } = await query<Entry | { id: null; failure: Failure | null }>(
        `
        WITH station AS (
          SELECT ${maintenanceOverlaps} AS maintenance
          FROM charging_stations s WHERE s.id = $1 FOR SHARE
        ), request AS (
          SELECT CASE
            WHEN $2::timestamptz <= statement_timestamp() THEN 'invalid'
            WHEN NOT EXISTS (SELECT 1 FROM station) THEN 'station-not-found'
            WHEN (SELECT maintenance FROM station) THEN 'unavailable'
          END AS failure
        ), new_session AS (
          INSERT INTO reservation_sessions (token_hash)
          SELECT $5 FROM request WHERE failure IS NULL AND $6::boolean
          RETURNING token_hash
        ), booking AS (
          INSERT INTO reservations (station_id, starts_at, ends_at, duration_hours, owner_token_hash,
            clean_percentage)
          SELECT $1, $2, $3, $4, $5, $7 FROM request
          WHERE failure IS NULL AND (
            EXISTS (SELECT 1 FROM new_session) OR EXISTS (
              SELECT 1 FROM reservation_sessions WHERE token_hash = $5 AND expires_at > statement_timestamp()
            )
          )
          RETURNING id, station_id, starts_at, ends_at, duration_hours, clean_percentage, cancelled_at
        )
        SELECT request.failure, booking.*, true AS owned FROM request LEFT JOIN booking ON true
      `,
        [stationId, new Date(start), new Date(end), duration, ownerHash, newSession, clean],
        true,
      );
      const row = rows[0];
      if (!row) throw new Error('Booking query returned no result.');
      if (row.id === null) throw new ReservationError(row.failure ?? 'forbidden');
      return toReservation(row);
    },

    async cancel(id: string, ownerHash: Buffer | null) {
      const { rowCount } = await query(
        `
        UPDATE reservations r SET cancelled_at = statement_timestamp()
        WHERE r.id = $1 AND r.owner_token_hash = $2 AND r.cancelled_at IS NULL
          AND r.starts_at > statement_timestamp()
          AND EXISTS (
            SELECT 1 FROM reservation_sessions WHERE token_hash = $2 AND expires_at > statement_timestamp()
          )
      `,
        [id, ownerHash],
        true,
      );
      if (rowCount === 1) return;

      const { rows } = await query<{ owned: boolean; cancelled: boolean }>(
        `
        SELECT EXISTS (
          SELECT 1 FROM reservation_sessions WHERE token_hash = $2
            AND token_hash = r.owner_token_hash AND expires_at > statement_timestamp()
        ) AS owned, r.cancelled_at IS NOT NULL AS cancelled
        FROM reservations r WHERE r.id = $1
      `,
        [id, ownerHash],
      );
      const row = rows[0];
      if (!row) throw new ReservationError('not-found');
      if (!row.owned) throw new ReservationError('forbidden');
      if (!row.cancelled) throw new ReservationError('cannot-cancel');
    },
  };
}
