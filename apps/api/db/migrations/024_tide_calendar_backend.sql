-- Migration 024: TideCalendar Family Backend (Snapshot Sync, 51-Tool MCP & Google OAuth Broker)
-- Piggy-backs safely on TrainEngine PostgreSQL with strict per-client RLS isolation.

CREATE TABLE IF NOT EXISTS tide_calendar_snapshots (
    client_id  UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    trainer_id UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    payload    JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE tide_calendar_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE tide_calendar_snapshots FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tide_calendar_snapshots_isolation ON tide_calendar_snapshots;
CREATE POLICY tide_calendar_snapshots_isolation ON tide_calendar_snapshots FOR ALL
    USING (
        app_role() = 'platform_admin'
        OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
    )
    WITH CHECK (
        app_role() = 'platform_admin'
        OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
    );

CREATE TABLE IF NOT EXISTS tide_google_connections (
    client_id         UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    trainer_id        UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    google_email      TEXT,
    access_token_enc  TEXT NOT NULL,
    refresh_token_enc TEXT,
    expires_at        TIMESTAMPTZ NOT NULL,
    scopes            TEXT NOT NULL DEFAULT '',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE tide_google_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE tide_google_connections FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tide_google_connections_isolation ON tide_google_connections;
CREATE POLICY tide_google_connections_isolation ON tide_google_connections FOR ALL
    USING (
        app_role() = 'platform_admin'
        OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
    )
    WITH CHECK (
        app_role() = 'platform_admin'
        OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
    );
