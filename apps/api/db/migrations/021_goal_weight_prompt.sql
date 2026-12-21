-- Migration 021: Track when a trainer explicitly updates Goal Weight on a workout plan
-- and chooses to prompt assigned clients to adopt the updated weight.

ALTER TABLE workout_schema_exercises
    ADD COLUMN IF NOT EXISTS goal_weight_updated_at TIMESTAMPTZ;
