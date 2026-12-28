-- Migration 023: Personal REST API Tokens for external apps (e.g. TideCalendar)
-- Allows each client to mint a revocable Bearer / X-API-Key token (te_api_...)
-- scoped strictly to their own habits, nutrition/meals, workouts, and activities via RLS.

CREATE TABLE IF NOT EXISTS client_api_tokens (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id   UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE UNIQUE,
    token_hash   TEXT NOT NULL UNIQUE,
    token_prefix TEXT NOT NULL,
    label        TEXT NOT NULL DEFAULT 'Personal REST API (TideCalendar)',
    last_used_at TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_api_tokens_hash
    ON client_api_tokens (token_hash);

ALTER TABLE client_api_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_api_tokens FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS client_api_tokens_isolation ON client_api_tokens;
CREATE POLICY client_api_tokens_isolation ON client_api_tokens FOR ALL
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
