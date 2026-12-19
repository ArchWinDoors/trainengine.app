-- Allow trainers to mark one or more workout plans as Starter Plans
-- that are automatically assigned to every new client on signup/onboarding.

ALTER TABLE workout_schemas
  ADD COLUMN IF NOT EXISTS is_starter BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_workout_schemas_starter
  ON workout_schemas (trainer_id)
  WHERE is_starter = TRUE;
