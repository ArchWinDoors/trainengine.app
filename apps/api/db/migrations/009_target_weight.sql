-- Migration 009: Prescribed Target Weight (kg) on Workout Plan Exercises
ALTER TABLE workout_schema_exercises
    ADD COLUMN IF NOT EXISTS target_weight_kg NUMERIC(6,2);
