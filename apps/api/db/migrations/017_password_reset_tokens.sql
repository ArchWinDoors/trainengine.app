-- ============================================================
-- 017_password_reset_tokens.sql
-- Self-service & trainer-triggered password reset tokens
-- (also allows OAuth-only users to set a password for email login)
-- ============================================================

CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trainer_id  UUID REFERENCES trainers(id) ON DELETE CASCADE,
    token_hash  TEXT NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ NOT NULL,
    used_at     TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires ON password_reset_tokens(expires_at);

ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_reset_tokens FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS password_reset_tokens_isolation ON password_reset_tokens;
CREATE POLICY password_reset_tokens_isolation ON password_reset_tokens FOR ALL USING (
  app_role() IN ('platform_admin', 'auth_system')
) WITH CHECK (
  app_role() IN ('platform_admin', 'auth_system')
);

GRANT SELECT, INSERT, UPDATE, DELETE ON password_reset_tokens TO trainengine_app;
