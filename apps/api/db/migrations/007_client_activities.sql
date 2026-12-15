-- ============================================================
-- 007_client_activities.sql
-- Client Non-Planned Goals & Freeform Activity Logs
-- (Walking, Swimming, Cardio, Housework, Yardwork, Custom)
-- ============================================================

CREATE TABLE IF NOT EXISTS client_activity_logs (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id       UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    activity_type    TEXT NOT NULL DEFAULT 'custom',
    title            TEXT NOT NULL,
    icon_key         TEXT NOT NULL DEFAULT 'directions_walk',
    duration_minutes INT NOT NULL DEFAULT 20 CHECK (duration_minutes >= 0),
    distance_km      NUMERIC(6,2),
    intensity        TEXT NOT NULL DEFAULT 'moderate' CHECK (intensity IN ('light', 'moderate', 'vigorous')),
    notes            TEXT,
    logged_date      DATE NOT NULL DEFAULT CURRENT_DATE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_client_activity_logs_client
    ON client_activity_logs(trainer_id, client_id, logged_date DESC, created_at DESC);

ALTER TABLE client_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_activity_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS client_activity_logs_isolation ON client_activity_logs;
CREATE POLICY client_activity_logs_isolation ON client_activity_logs FOR ALL USING (
    app_role() = 'platform_admin'
    OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
    OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
) WITH CHECK (
    app_role() = 'platform_admin'
    OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
    OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
);
