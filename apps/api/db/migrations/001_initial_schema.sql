-- ============================================================
-- 001_initial_schema.sql
-- Train Engine (trainengine.app) — Multi-Tenant PostgreSQL 15+ Schema
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Migration tracking table
CREATE TABLE IF NOT EXISTS schema_migrations (
    version    TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 1. PLATFORM TENANCY, DOMAINS & WHITE-LABEL BRANDING
-- ============================================================

CREATE TABLE trainers (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug              TEXT NOT NULL UNIQUE,           -- e.g. 'apex' -> apex.trainengine.app
    business_name     TEXT NOT NULL,
    owner_email       TEXT NOT NULL,
    status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'onboarding')),
    allow_self_signup BOOLEAN NOT NULL DEFAULT FALSE, -- false = invite-only clients
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE trainer_domains (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id          UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    hostname            TEXT NOT NULL UNIQUE,         -- lowercase, e.g. 'app.apextraining.io' or 'apex.trainengine.app'
    is_primary          BOOLEAN NOT NULL DEFAULT FALSE,
    domain_type         TEXT NOT NULL CHECK (domain_type IN ('subdomain', 'custom')),
    verification_status TEXT NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending', 'verified', 'ssl_active', 'failed')),
    verified_at         TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_trainer_domains_trainer ON trainer_domains(trainer_id);

CREATE TABLE trainer_branding (
    trainer_id              UUID PRIMARY KEY REFERENCES trainers(id) ON DELETE CASCADE,
    brand_name              TEXT NOT NULL,
    logo_url                TEXT,
    favicon_url             TEXT,
    hero_banner_url         TEXT,
    primary_color_hex       TEXT NOT NULL DEFAULT '#34D399',
    on_primary_hex          TEXT NOT NULL DEFAULT '#111112',
    header_gradient_end_hex TEXT NOT NULL DEFAULT '#11C28A',
    show_powered_by         BOOLEAN NOT NULL DEFAULT TRUE,
    support_email           TEXT,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 2. USERS, AUTHENTICATION, INVITES & CLIENT PROFILES
-- ============================================================

CREATE TABLE users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id    UUID REFERENCES trainers(id) ON DELETE CASCADE, -- NULL only for platform_admin
    role          TEXT NOT NULL CHECK (role IN ('platform_admin', 'trainer', 'client')),
    email         TEXT NOT NULL,
    password_hash TEXT,                                           -- scrypt hash (NULL if OAuth-only)
    full_name     TEXT NOT NULL,
    avatar_url    TEXT,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (trainer_id, email)
);
CREATE INDEX idx_users_trainer_role ON users(trainer_id, role);
CREATE INDEX idx_users_email_lower ON users(LOWER(email));

CREATE TABLE oauth_accounts (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trainer_id       UUID REFERENCES trainers(id) ON DELETE CASCADE,
    provider         TEXT NOT NULL CHECK (provider IN ('google', 'apple')),
    provider_user_id TEXT NOT NULL,
    email            TEXT NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (trainer_id, provider, provider_user_id)
);

CREATE TABLE sessions (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trainer_id  UUID REFERENCES trainers(id) ON DELETE CASCADE,
    token_hash  TEXT NOT NULL UNIQUE,
    user_agent  TEXT,
    ip_address  INET,
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

CREATE TABLE oauth_exchange_codes (
    code        TEXT PRIMARY KEY,
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    trainer_id  UUID REFERENCES trainers(id) ON DELETE CASCADE,
    return_host TEXT NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL
);

CREATE TABLE client_invites (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    email       TEXT NOT NULL,
    full_name   TEXT,
    token_hash  TEXT NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ NOT NULL,
    accepted_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_client_invites_trainer ON client_invites(trainer_id, created_at DESC);

CREATE TABLE client_profiles (
    user_id        UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    trainer_id     UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    sex            TEXT,
    height_cm      NUMERIC(5,1),
    date_of_birth  DATE,
    timezone       TEXT NOT NULL DEFAULT 'UTC',
    language       TEXT NOT NULL DEFAULT 'en',
    appearance     TEXT NOT NULL DEFAULT 'dark' CHECK (appearance IN ('system', 'dark', 'light')),
    goal_summary   TEXT,
    integrations   JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================
-- 3. EXERCISE LIBRARY (GLOBAL CDN + TRAINER CUSTOM + YOUTUBE OVERRIDES)
-- ============================================================

CREATE TABLE exercises (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id          UUID REFERENCES trainers(id) ON DELETE CASCADE, -- NULL = global Train Engine library
    slug                TEXT NOT NULL,
    name                TEXT NOT NULL,
    category            TEXT NOT NULL DEFAULT 'strength' CHECK (category IN ('strength', 'mobility', 'cardio', 'rehab', 'core')),
    primary_muscles     TEXT[] NOT NULL DEFAULT '{}',
    secondary_muscles   TEXT[] NOT NULL DEFAULT '{}',
    equipment           TEXT,
    thumbnail_key       TEXT, -- Relative S3 key (white-bg anatomical WebP/PNG)
    poster_key          TEXT, -- Relative S3 key (video poster frame)
    demo_video_key      TEXT, -- Relative S3 key (H.264 MP4 +faststart loop)
    demo_video_webm_key TEXT, -- Optional relative S3 key (VP9 WebM loop)
    youtube_video_id    TEXT, -- Validated 11-char YouTube ID for trainer custom exercises
    youtube_start_sec   INT,
    instructions        TEXT,
    default_metrics     TEXT[] NOT NULL DEFAULT ARRAY['reps', 'weight'],
    is_published        BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE NULLS NOT DISTINCT (trainer_id, slug)
);
CREATE INDEX idx_exercises_trainer ON exercises(trainer_id);
CREATE INDEX idx_exercises_muscles ON exercises USING GIN (primary_muscles);

CREATE TABLE trainer_exercise_overrides (
    trainer_id          UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    exercise_id         UUID NOT NULL REFERENCES exercises(id) ON DELETE CASCADE,
    youtube_video_id    TEXT, -- Trainer's default YouTube technique video for a global exercise
    youtube_start_sec   INT,
    default_coach_cue   TEXT,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (trainer_id, exercise_id)
);

-- ============================================================
-- 4. WORKOUT SCHEMAS, SECTIONS & CLIENT ASSIGNMENTS
-- ============================================================

CREATE TABLE workout_schemas (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id      UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    title           TEXT NOT NULL,
    hero_image_url  TEXT,
    workout_notes   TEXT,
    is_template     BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_workout_schemas_trainer ON workout_schemas(trainer_id);

CREATE TABLE workout_schema_sections (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id    UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    schema_id     UUID NOT NULL REFERENCES workout_schemas(id) ON DELETE CASCADE,
    title         TEXT NOT NULL,
    section_type  TEXT NOT NULL DEFAULT 'regular' CHECK (section_type IN ('regular', 'superset', 'circuit')),
    section_notes TEXT,
    sort_order    INT NOT NULL DEFAULT 0
);
CREATE INDEX idx_schema_sections_schema ON workout_schema_sections(schema_id, sort_order);

CREATE TABLE workout_schema_exercises (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id         UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    section_id         UUID NOT NULL REFERENCES workout_schema_sections(id) ON DELETE CASCADE,
    exercise_id        UUID NOT NULL REFERENCES exercises(id),
    sort_order         INT NOT NULL DEFAULT 0,
    prescribed_sets    INT NOT NULL DEFAULT 3,
    rep_range_label    TEXT,
    time_target_label  TEXT,
    rir_target         TEXT,
    rest_seconds       INT DEFAULT 60,
    tracking_columns   TEXT[] NOT NULL DEFAULT ARRAY['reps', 'weight'],
    coach_cue          TEXT,
    technique_yt_id    TEXT, -- Optional routine-specific YouTube technique video override (11-char ID)
    technique_yt_start INT
);
CREATE INDEX idx_schema_exercises_section ON workout_schema_exercises(section_id, sort_order);

CREATE TABLE client_workout_assignments (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id    UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    schema_id     UUID NOT NULL REFERENCES workout_schemas(id) ON DELETE CASCADE,
    schedule_days SMALLINT[],
    sort_order    INT NOT NULL DEFAULT 0,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_assignments_client ON client_workout_assignments(trainer_id, client_id, is_active);

-- ============================================================
-- 5. WORKOUT SESSIONS & SET LOGS (PROGRESS & 1RM ANALYTICS)
-- ============================================================

CREATE TABLE workout_sessions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id       UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    schema_id        UUID REFERENCES workout_schemas(id) ON DELETE SET NULL,
    routine_title    TEXT NOT NULL,
    status           TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'completed', 'discarded')),
    started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    completed_at     TIMESTAMPTZ,
    duration_seconds INT,
    client_notes     TEXT
);
CREATE INDEX idx_workout_sessions_client ON workout_sessions(trainer_id, client_id, started_at DESC);

CREATE TABLE workout_set_logs (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id     UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    session_id     UUID NOT NULL REFERENCES workout_sessions(id) ON DELETE CASCADE,
    client_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id    UUID NOT NULL REFERENCES exercises(id),
    set_number     INT NOT NULL,
    reps           INT,
    weight_kg      NUMERIC(6,2),
    time_seconds   INT,
    rir            NUMERIC(3,1),
    is_completed   BOOLEAN NOT NULL DEFAULT FALSE,
    est_one_rm_kg  NUMERIC(7,2) GENERATED ALWAYS AS (
        CASE
            WHEN weight_kg > 0 AND reps > 0 THEN ROUND(weight_kg * (1 + reps / 30.0), 2)
            ELSE NULL
        END
    ) STORED,
    volume_kg      NUMERIC(9,2) GENERATED ALWAYS AS (
        CASE
            WHEN weight_kg > 0 AND reps > 0 THEN ROUND(weight_kg * reps, 2)
            ELSE NULL
        END
    ) STORED,
    logged_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (session_id, exercise_id, set_number)
);
CREATE INDEX idx_set_logs_history ON workout_set_logs(trainer_id, client_id, exercise_id, logged_at DESC);

-- ============================================================
-- 6. HABITS, CHECK-INS, NUTRITION, NOTES, MESSAGES & RESOURCES
-- ============================================================

CREATE TABLE client_habits (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id   UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title        TEXT NOT NULL,
    icon_key     TEXT NOT NULL DEFAULT 'target',
    target_value NUMERIC(8,2) NOT NULL,
    unit         TEXT NOT NULL,
    frequency    TEXT NOT NULL DEFAULT 'daily',
    coach_note   TEXT,
    is_active    BOOLEAN NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_client_habits_client ON client_habits(trainer_id, client_id, is_active);

CREATE TABLE habit_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    habit_id    UUID NOT NULL REFERENCES client_habits(id) ON DELETE CASCADE,
    client_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    logged_date DATE NOT NULL,
    value       NUMERIC(8,2) NOT NULL DEFAULT 0,
    completed   BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (habit_id, logged_date)
);
CREATE INDEX idx_habit_logs_client_date ON habit_logs(trainer_id, client_id, logged_date DESC);

CREATE TABLE checkin_templates (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id       UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    title            TEXT NOT NULL,
    banner_image_url TEXT,
    questions        JSONB NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE client_checkin_assignments (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id    UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    template_id   UUID NOT NULL REFERENCES checkin_templates(id) ON DELETE CASCADE,
    cadence       TEXT NOT NULL DEFAULT 'post_workout',
    next_due_date DATE,
    is_active     BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE checkin_submissions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id       UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id        UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    template_id      UUID NOT NULL REFERENCES checkin_templates(id),
    session_id       UUID REFERENCES workout_sessions(id) ON DELETE SET NULL,
    submitted_date   DATE NOT NULL DEFAULT CURRENT_DATE,
    answers          JSONB NOT NULL,
    needs_attention  BOOLEAN NOT NULL DEFAULT FALSE,
    reviewed_at      TIMESTAMPTZ,
    trainer_feedback TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_checkins_review_queue ON checkin_submissions(trainer_id, reviewed_at) WHERE reviewed_at IS NULL;

CREATE TABLE foods (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id   UUID REFERENCES trainers(id) ON DELETE CASCADE, -- NULL = verified global catalog
    client_id    UUID REFERENCES users(id) ON DELETE CASCADE,
    name         TEXT NOT NULL,
    serving_desc TEXT NOT NULL,
    calories     INT NOT NULL,
    protein_g    NUMERIC(6,1) NOT NULL DEFAULT 0,
    carbs_g      NUMERIC(6,1) NOT NULL DEFAULT 0,
    fat_g        NUMERIC(6,1) NOT NULL DEFAULT 0,
    is_verified  BOOLEAN NOT NULL DEFAULT FALSE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_foods_name ON foods(LOWER(name));

CREATE TABLE client_meals (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name        TEXT NOT NULL,
    items       JSONB NOT NULL DEFAULT '[]'::jsonb,
    calories    INT NOT NULL DEFAULT 0,
    protein_g   NUMERIC(6,1) NOT NULL DEFAULT 0,
    carbs_g     NUMERIC(6,1) NOT NULL DEFAULT 0,
    fat_g       NUMERIC(6,1) NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE client_nutrition_targets (
    client_id  UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    trainer_id UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    calories   INT,
    protein_g  INT,
    carbs_g    INT,
    fat_g      INT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE nutrition_logs (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    logged_date DATE NOT NULL,
    meal_slot   TEXT NOT NULL CHECK (meal_slot IN ('breakfast', 'lunch', 'dinner', 'snacks')),
    food_id     UUID REFERENCES foods(id) ON DELETE SET NULL,
    item_name   TEXT NOT NULL,
    calories    INT NOT NULL,
    protein_g   NUMERIC(6,1) NOT NULL DEFAULT 0,
    carbs_g     NUMERIC(6,1) NOT NULL DEFAULT 0,
    fat_g       NUMERIC(6,1) NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_nutrition_logs_day ON nutrition_logs(trainer_id, client_id, logged_date);

CREATE TABLE coach_notes (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_id  UUID NOT NULL REFERENCES users(id),
    title      TEXT,
    body       TEXT NOT NULL,
    is_pinned  BOOLEAN NOT NULL DEFAULT FALSE,
    read_at    TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_coach_notes_client ON coach_notes(trainer_id, client_id, created_at DESC);

CREATE TABLE messages (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id   UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sender_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body         TEXT NOT NULL,
    read_at      TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_messages_thread ON messages(trainer_id, client_id, created_at DESC);

CREATE TABLE resources (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id   UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    bucket       TEXT NOT NULL CHECK (bucket IN ('vault', 'collection')),
    title        TEXT NOT NULL,
    description  TEXT,
    file_path    TEXT,
    external_url TEXT,
    client_id    UUID REFERENCES users(id) ON DELETE CASCADE, -- NULL = shared with all clients of trainer
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_resources_trainer ON resources(trainer_id, bucket);

CREATE TABLE progress_photos (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trainer_id UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    file_path  TEXT NOT NULL,
    taken_date DATE NOT NULL DEFAULT CURRENT_DATE,
    caption    TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE step_logs (
    trainer_id  UUID NOT NULL REFERENCES trainers(id) ON DELETE CASCADE,
    client_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    logged_date DATE NOT NULL,
    steps       INT NOT NULL DEFAULT 0,
    source      TEXT DEFAULT 'manual',
    PRIMARY KEY (client_id, logged_date)
);
CREATE INDEX idx_step_logs_trainer_date ON step_logs(trainer_id, client_id, logged_date DESC);
