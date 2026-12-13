-- ============================================================
-- 003_platform_settings.sql
-- Platform-wide Maintenance Mode "Light Switch" & Per-Tenant Maintenance Flag
-- ============================================================

CREATE TABLE IF NOT EXISTS platform_settings (
    id                  SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    maintenance_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    maintenance_message TEXT NOT NULL DEFAULT 'We are performing scheduled platform upgrades and tuning the engine. We will be back shortly.',
    updated_by          UUID REFERENCES users(id) ON DELETE SET NULL,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO platform_settings (id, maintenance_enabled)
VALUES (1, FALSE)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_settings FORCE ROW LEVEL SECURITY;

CREATE POLICY platform_settings_select ON platform_settings FOR SELECT USING (
    app_role() IN ('platform_admin', 'auth_system', 'public', 'trainer', 'client')
);
CREATE POLICY platform_settings_mutate ON platform_settings FOR ALL USING (
    app_role() = 'platform_admin'
) WITH CHECK (
    app_role() = 'platform_admin'
);

ALTER TABLE trainers
    ADD COLUMN IF NOT EXISTS maintenance_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS maintenance_message TEXT;
