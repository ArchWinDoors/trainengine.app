-- Migration 014: Multi-Week Program Schedule (Week 1, Week 2, Week 3, ...)
-- Works alongside schedule_days (Mon-Sun) so trainers can assign workout plans to specific program weeks
-- (or leave schedule_weeks NULL for "Every Week") and set each client's current active week.

ALTER TABLE client_workout_assignments
  ADD COLUMN IF NOT EXISTS schedule_weeks SMALLINT[];

ALTER TABLE client_profiles
  ADD COLUMN IF NOT EXISTS program_current_week SMALLINT NOT NULL DEFAULT 1
    CHECK (program_current_week >= 1 AND program_current_week <= 16),
  ADD COLUMN IF NOT EXISTS program_total_weeks SMALLINT NOT NULL DEFAULT 4
    CHECK (program_total_weeks >= 1 AND program_total_weeks <= 16),
  ADD COLUMN IF NOT EXISTS program_start_date DATE;
