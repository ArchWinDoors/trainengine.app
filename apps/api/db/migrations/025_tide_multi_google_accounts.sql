-- Migration 025: Multi-Google Account Support for Maede / TideCalendar
-- Allows each user to connect multiple Google accounts (personal, work, family) simultaneously.

UPDATE tide_google_connections
SET google_email = COALESCE(NULLIF(TRIM(google_email), ''), 'primary')
WHERE google_email IS NULL OR TRIM(google_email) = '';

ALTER TABLE tide_google_connections
  ALTER COLUMN google_email SET NOT NULL,
  ALTER COLUMN google_email SET DEFAULT 'primary';

ALTER TABLE tide_google_connections
  DROP CONSTRAINT IF EXISTS tide_google_connections_pkey;

ALTER TABLE tide_google_connections
  ADD PRIMARY KEY (client_id, google_email);

CREATE INDEX IF NOT EXISTS idx_tide_google_connections_client
  ON tide_google_connections (client_id, updated_at DESC);
