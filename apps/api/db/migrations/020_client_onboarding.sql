-- Client Onboarding Questionnaires, Liability Waivers (with touch signature),
-- and cached AI-generated workout plan suggestions.

CREATE TABLE client_onboarding_requests (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id        UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id         UUID REFERENCES users(id) ON DELETE SET NULL,
    email             TEXT NOT NULL,
    full_name         TEXT,
    token_hash        TEXT NOT NULL UNIQUE,
    status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
    responses         JSONB NOT NULL DEFAULT '{}'::jsonb,
    waiver_accepted   BOOLEAN NOT NULL DEFAULT FALSE,
    signed_name       TEXT,
    signed_date       DATE,
    signature_data    TEXT,
    ai_plan           JSONB,
    ai_generated_at   TIMESTAMPTZ,
    expires_at        TIMESTAMPTZ NOT NULL,
    completed_at      TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_onboarding_trainer ON client_onboarding_requests (trainer_id, created_at DESC);
CREATE INDEX idx_onboarding_client ON client_onboarding_requests (client_id) WHERE client_id IS NOT NULL;
CREATE INDEX idx_onboarding_email ON client_onboarding_requests (trainer_id, LOWER(email));

ALTER TABLE client_onboarding_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_onboarding_requests FORCE ROW LEVEL SECURITY;

CREATE POLICY client_onboarding_select ON client_onboarding_requests FOR SELECT USING (
    app_role() IN ('platform_admin', 'auth_system')
    OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
    OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
);

CREATE POLICY client_onboarding_mutate ON client_onboarding_requests FOR ALL USING (
    app_role() IN ('platform_admin', 'auth_system')
    OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
) WITH CHECK (
    app_role() IN ('platform_admin', 'auth_system')
    OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
);
