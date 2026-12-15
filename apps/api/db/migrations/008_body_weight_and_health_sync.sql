-- Migration 008: Client Body Weight Tracking + Personal Health Sync Webhook Tokens
-- Enables client weigh-in tracking (manual or synced from Apple Health / Shortcuts / Health Auto Export)
-- and secure per-client bearer tokens for Option 2 Health Sync ingestion.

CREATE TABLE IF NOT EXISTS body_weight_logs (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id   UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    logged_date  DATE NOT NULL DEFAULT CURRENT_DATE,
    weight_kg    NUMERIC(6,2) NOT NULL CHECK (weight_kg > 0 AND weight_kg < 500),
    body_fat_pct NUMERIC(4,1) CHECK (body_fat_pct IS NULL OR (body_fat_pct >= 1 AND body_fat_pct <= 80)),
    notes        TEXT,
    source       TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'apple_shortcut', 'health_sync')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (client_id, logged_date)
);

CREATE INDEX IF NOT EXISTS idx_body_weight_logs_client_date
    ON body_weight_logs (trainer_id, client_id, logged_date DESC);

ALTER TABLE body_weight_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE body_weight_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS body_weight_logs_isolation ON body_weight_logs;
CREATE POLICY body_weight_logs_isolation ON body_weight_logs FOR ALL
    USING (
        app_role() = 'platform_admin'
        OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
        OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
    )
    WITH CHECK (
        app_role() = 'platform_admin'
        OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
        OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
    );

CREATE TABLE IF NOT EXISTS client_health_sync_tokens (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id        UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE UNIQUE,
    token_hash        TEXT NOT NULL UNIQUE,
    token_prefix      TEXT NOT NULL,
    label             TEXT NOT NULL DEFAULT 'Apple Health / Shortcut Sync',
    last_synced_at    TIMESTAMPTZ,
    last_sync_summary JSONB,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_health_sync_tokens_hash
    ON client_health_sync_tokens (token_hash);

ALTER TABLE client_health_sync_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_health_sync_tokens FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS client_health_sync_tokens_isolation ON client_health_sync_tokens;
CREATE POLICY client_health_sync_tokens_isolation ON client_health_sync_tokens FOR ALL
    USING (
        app_role() = 'platform_admin'
        OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
        OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
    )
    WITH CHECK (
        app_role() = 'platform_admin'
        OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
        OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
    );
