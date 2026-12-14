-- ============================================================
-- 004_goal_categories.sql
-- Global & Trainer Goal Categories + Starter Habit Templates
-- ============================================================

CREATE TABLE IF NOT EXISTS goal_categories (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id      UUID REFERENCES trainers(id) ON DELETE CASCADE, -- NULL = global TrainEngine category
    slug            TEXT NOT NULL,
    name            TEXT NOT NULL,
    description     TEXT,
    icon_key        TEXT NOT NULL DEFAULT 'flag',
    default_unit    TEXT,
    default_target  NUMERIC(8,2),
    sort_order      INT NOT NULL DEFAULT 0,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (trainer_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_goal_categories_trainer ON goal_categories(trainer_id, sort_order);

CREATE TABLE IF NOT EXISTS habit_templates (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id        UUID REFERENCES trainers(id) ON DELETE CASCADE, -- NULL = global platform starter template
    category_id       UUID REFERENCES goal_categories(id) ON DELETE SET NULL,
    title             TEXT NOT NULL,
    icon_key          TEXT NOT NULL DEFAULT 'check_circle',
    target_value      NUMERIC(8,2) NOT NULL DEFAULT 1,
    unit              TEXT NOT NULL DEFAULT 'times',
    frequency         TEXT NOT NULL DEFAULT 'daily',
    default_coach_cue TEXT,
    is_active         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_habit_templates_trainer ON habit_templates(trainer_id, category_id);

ALTER TABLE client_habits
    ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES goal_categories(id) ON DELETE SET NULL;

-- ============================================================
-- DEFAULT GLOBAL GOAL CATEGORIES & STARTER TEMPLATES
-- (Inserted prior to FORCE ROW LEVEL SECURITY so migrator role can seed cleanly)
-- ============================================================

INSERT INTO goal_categories (trainer_id, slug, name, description, icon_key, default_unit, default_target, sort_order)
VALUES
    (NULL, 'strength-hypertrophy', 'Strength & Hypertrophy', 'Progressive overload, 1RM targets, and weekly resistance sessions.', 'fitness_center', 'sessions', 4, 10),
    (NULL, 'cardio-conditioning', 'Cardio & Conditioning', 'Zone 2 aerobic base, interval work, and endurance milestones.', 'directions_run', 'mins', 30, 20),
    (NULL, 'mobility-rehab', 'Mobility & Rehab', 'Daily joint prep, stretching routines, and injury prevention work.', 'self_improvement', 'mins', 15, 30),
    (NULL, 'hydration-nutrition', 'Hydration & Nutrition', 'Daily water intake, protein compliance, and whole-food targets.', 'water_drop', 'L', 3, 40),
    (NULL, 'recovery-sleep', 'Recovery & Sleep', 'Sleep duration, wind-down routines, and readiness check-ins.', 'bedtime', 'hrs', 8, 50),
    (NULL, 'daily-movement', 'Daily Movement & Steps', 'NEAT step count goals and active recovery walks.', 'footprint', 'steps', 8000, 60)
ON CONFLICT (trainer_id, slug) DO NOTHING;

INSERT INTO habit_templates (trainer_id, category_id, title, icon_key, target_value, unit, frequency, default_coach_cue)
SELECT NULL, gc.id, t.title, t.icon_key, t.target_value, t.unit, t.frequency, t.cue
FROM (
    VALUES
        ('hydration-nutrition', 'Daily Water Intake', 'water_drop', 3.00, 'L', 'daily', 'Finish 1L before noon and keep a bottle on your desk.'),
        ('hydration-nutrition', 'Daily Protein Target', 'restaurant', 150.00, 'g', 'daily', 'Anchor every meal around 35-45g of lean protein.'),
        ('daily-movement', 'Daily Step Goal', 'footprint', 8000.00, 'steps', 'daily', 'A 15-minute post-meal walk makes hitting your step goal effortless.'),
        ('recovery-sleep', 'Quality Sleep Window', 'bedtime', 7.50, 'hrs', 'daily', 'Screens off 45 minutes before bed to improve deep recovery.'),
        ('mobility-rehab', 'Morning Mobility Flow', 'self_improvement', 10.00, 'mins', 'daily', 'Focus on thoracic rotation, hip flexors, and ankle dorsiflexion.')
) AS t(cat_slug, title, icon_key, target_value, unit, frequency, cue)
JOIN goal_categories gc ON gc.trainer_id IS NULL AND gc.slug = t.cat_slug
WHERE NOT EXISTS (
    SELECT 1 FROM habit_templates ht WHERE ht.trainer_id IS NULL AND ht.title = t.title
);

-- ============================================================
-- ROW-LEVEL SECURITY
-- ============================================================

ALTER TABLE goal_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE goal_categories FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS goal_categories_select ON goal_categories;
CREATE POLICY goal_categories_select ON goal_categories FOR SELECT USING (
    app_role() = 'platform_admin'
    OR (trainer_id IS NULL AND is_active = TRUE)
    OR trainer_id = app_trainer_id()
);

DROP POLICY IF EXISTS goal_categories_mutate ON goal_categories;
CREATE POLICY goal_categories_mutate ON goal_categories FOR ALL USING (
    app_role() = 'platform_admin'
    OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
) WITH CHECK (
    app_role() = 'platform_admin'
    OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
);

ALTER TABLE habit_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE habit_templates FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS habit_templates_select ON habit_templates;
CREATE POLICY habit_templates_select ON habit_templates FOR SELECT USING (
    app_role() = 'platform_admin'
    OR (trainer_id IS NULL AND is_active = TRUE)
    OR trainer_id = app_trainer_id()
);

DROP POLICY IF EXISTS habit_templates_mutate ON habit_templates;
CREATE POLICY habit_templates_mutate ON habit_templates FOR ALL USING (
    app_role() = 'platform_admin'
    OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
) WITH CHECK (
    app_role() = 'platform_admin'
    OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
);
