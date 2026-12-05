-- Up Migration

CREATE TABLE charging_stations (
    id text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9][A-Za-z0-9_-]*$'),
    name text NOT NULL CHECK (btrim(name) <> ''),
    location text NOT NULL CHECK (btrim(location) <> ''),
    power_kw integer NOT NULL CHECK (power_kw > 0),
    connector text NOT NULL CHECK (connector IN ('CCS2', 'Type 2')),
    maintenance_start timestamptz,
    maintenance_end timestamptz,
    CONSTRAINT charging_stations_maintenance_period CHECK (
        (maintenance_start IS NULL AND maintenance_end IS NULL)
        OR (maintenance_start IS NOT NULL AND maintenance_end IS NOT NULL
            AND isfinite(maintenance_start) AND isfinite(maintenance_end)
            AND maintenance_start < maintenance_end)
    )
);

CREATE TABLE reservations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    station_id text NOT NULL REFERENCES charging_stations (id),
    owner_token_hash bytea NOT NULL CHECK (octet_length(owner_token_hash) = 32),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    duration_hours smallint NOT NULL CHECK (duration_hours BETWEEN 1 AND 6),
    clean_percentage numeric(5, 2) CHECK (clean_percentage BETWEEN 0 AND 100),
    created_at timestamptz NOT NULL DEFAULT now(),
    cancelled_at timestamptz,
    CONSTRAINT reservations_period CHECK (
        isfinite(starts_at) AND isfinite(ends_at)
        AND ends_at = starts_at + duration_hours * interval '1 hour'
    )
);

CREATE INDEX reservations_station_start_idx ON reservations (station_id, starts_at);
CREATE INDEX reservations_owner_start_idx ON reservations (owner_token_hash, starts_at);

-- Down Migration

DROP TABLE reservations;
DROP TABLE charging_stations;
