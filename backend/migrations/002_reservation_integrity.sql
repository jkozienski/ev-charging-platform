-- Up Migration

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;

CREATE TABLE reservation_sessions (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    expires_at timestamptz NOT NULL DEFAULT (statement_timestamp() + interval '8760 hours')
);

ALTER TABLE reservations ADD CONSTRAINT reservations_owner_session_fkey
    FOREIGN KEY (owner_token_hash) REFERENCES reservation_sessions (token_hash) NOT VALID;

ALTER TABLE reservations ADD CONSTRAINT reservations_no_overlap
    EXCLUDE USING gist (
        station_id WITH =,
        tstzrange(starts_at, ends_at, '[)') WITH &&
    ) WHERE (cancelled_at IS NULL);

-- Down Migration

ALTER TABLE reservations DROP CONSTRAINT reservations_no_overlap;
ALTER TABLE reservations DROP CONSTRAINT reservations_owner_session_fkey;
DROP TABLE reservation_sessions;
