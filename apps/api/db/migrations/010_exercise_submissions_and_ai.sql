-- Migration 010: Trainer Custom Exercise Global DB Submissions + AI Character Styles / Veo Config

ALTER TABLE exercises
    ADD COLUMN IF NOT EXISTS submitted_for_global BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS submitted_by_trainer_id UUID REFERENCES trainers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_exercises_global_submissions
    ON exercises (submitted_for_global, submitted_at DESC)
    WHERE submitted_for_global = TRUE AND trainer_id IS NOT NULL;

ALTER TABLE platform_settings
    ADD COLUMN IF NOT EXISTS ai_animation_config JSONB NOT NULL DEFAULT '{
      "maleCharacterKey": null,
      "femaleCharacterKey": null,
      "promptTemplate": "Clean studio fitness exercise demonstration on a pure solid white #FFFFFF background. The athletic character shown in the reference image performs {{exerciseName}} ({{equipment}}) with textbook biomechanics and smooth, controlled tempo. Fixed side-three-quarter camera angle, full body visible from head to toe, soft even studio lighting, seamless looping motion, no text, no captions, no watermarks.",
      "aspectRatio": "16:9",
      "durationSeconds": 6
    }'::jsonb;
