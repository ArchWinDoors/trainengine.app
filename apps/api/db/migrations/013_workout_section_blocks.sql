-- Migration 013: Reusable Workout Section Blocks (Warmup / Mobility / Workout / Finisher / Cooldown)
-- Allows trainers to save any workout plan section as a reusable block and drop it into any plan in 1 click.

CREATE TABLE IF NOT EXISTS workout_section_blocks (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id    UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    title         TEXT NOT NULL,
    block_kind    TEXT NOT NULL DEFAULT 'warmup' CHECK (block_kind IN ('warmup', 'mobility', 'workout', 'finisher', 'cooldown')),
    section_type  TEXT NOT NULL DEFAULT 'regular' CHECK (section_type IN ('regular', 'superset', 'circuit')),
    section_notes TEXT,
    exercises     JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workout_section_blocks_trainer
    ON workout_section_blocks (trainer_id, LOWER(title));

ALTER TABLE workout_section_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE workout_section_blocks FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS workout_section_blocks_isolation ON workout_section_blocks;
CREATE POLICY workout_section_blocks_isolation ON workout_section_blocks FOR ALL
    USING (
        app_role() = 'platform_admin'
        OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
    )
    WITH CHECK (
        app_role() = 'platform_admin'
        OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
    );
