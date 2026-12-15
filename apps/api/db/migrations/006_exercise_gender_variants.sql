-- ============================================================
-- 006_exercise_gender_variants.sql
-- Male (default) & Female Exercise Animation Media Variants
-- ============================================================

ALTER TABLE exercises
    ADD COLUMN IF NOT EXISTS female_thumbnail_key       TEXT,
    ADD COLUMN IF NOT EXISTS female_poster_key          TEXT,
    ADD COLUMN IF NOT EXISTS female_demo_video_key      TEXT,
    ADD COLUMN IF NOT EXISTS female_demo_video_webm_key TEXT;
