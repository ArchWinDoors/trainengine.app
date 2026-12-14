-- ============================================================
-- 005_trainer_landing_and_logos.sql
-- Dual Logo Support (Wide/Full Logo + Square App Icon)
-- & Optional Personalised Trainer Landing Page
-- ============================================================

ALTER TABLE trainer_branding
    ADD COLUMN IF NOT EXISTS icon_url TEXT,
    ADD COLUMN IF NOT EXISTS landing_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS landing_config JSONB NOT NULL DEFAULT '{}'::jsonb;
