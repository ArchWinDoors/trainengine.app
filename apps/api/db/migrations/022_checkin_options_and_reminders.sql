-- 022_checkin_options_and_reminders.sql
-- Adds trainer-configurable check-in trigger mode (post_workout vs daily vs weekly)
-- and daily notification reminder preferences.

ALTER TABLE checkin_templates
  ADD COLUMN IF NOT EXISTS trigger_mode TEXT NOT NULL DEFAULT 'post_workout'
    CHECK (trigger_mode IN ('post_workout', 'daily', 'weekly')),
  ADD COLUMN IF NOT EXISTS reminder_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS reminder_time TEXT;

ALTER TABLE client_checkin_assignments
  ADD COLUMN IF NOT EXISTS last_reminded_date DATE;
