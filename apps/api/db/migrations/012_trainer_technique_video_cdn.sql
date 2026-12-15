-- 012_trainer_technique_video_cdn.sql
-- Allows trainers to upload their own technique videos (up to 40 MB) directly to S3 / CloudFront CDN
-- across custom exercises, trainer exercise overrides, and routine-specific workout schema exercises.

ALTER TABLE exercises
  ADD COLUMN IF NOT EXISTS technique_video_key TEXT;

ALTER TABLE trainer_exercise_overrides
  ADD COLUMN IF NOT EXISTS technique_video_key TEXT;

ALTER TABLE workout_schema_exercises
  ADD COLUMN IF NOT EXISTS technique_video_key TEXT;
