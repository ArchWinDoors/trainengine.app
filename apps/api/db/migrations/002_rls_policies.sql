-- ============================================================
-- 002_rls_policies.sql
-- Train Engine — PostgreSQL Row-Level Security (Multi-Tenant Isolation)
-- ============================================================

-- Helper functions reading transaction-local session context set by Fastify:
--   SELECT set_config('app.role',       'trainer'|'client'|'platform_admin'|'public', true);
--   SELECT set_config('app.trainer_id', '<uuid>', true);
--   SELECT set_config('app.user_id',    '<uuid>', true);

CREATE OR REPLACE FUNCTION app_role() RETURNS TEXT
LANGUAGE SQL STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('app.role', true), ''), 'public');
$$;

CREATE OR REPLACE FUNCTION app_trainer_id() RETURNS UUID
LANGUAGE SQL STABLE AS $$
  SELECT NULLIF(current_setting('app.trainer_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_user_id() RETURNS UUID
LANGUAGE SQL STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$;

-- ============================================================
-- 1. TENANCY & BRANDING TABLES
-- ============================================================
-- Public requests need read-only lookup of domains & branding by Host header.

ALTER TABLE trainers ENABLE ROW LEVEL SECURITY;
ALTER TABLE trainers FORCE ROW LEVEL SECURITY;

CREATE POLICY trainers_select ON trainers FOR SELECT USING (
  app_role() IN ('platform_admin', 'auth_system')
  OR (app_role() = 'public' AND status = 'active')
  OR id = app_trainer_id()
);
CREATE POLICY trainers_mutate ON trainers FOR ALL USING (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND id = app_trainer_id())
) WITH CHECK (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND id = app_trainer_id())
);

ALTER TABLE trainer_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE trainer_domains FORCE ROW LEVEL SECURITY;

CREATE POLICY trainer_domains_select ON trainer_domains FOR SELECT USING (
  app_role() IN ('platform_admin', 'auth_system', 'public')
  OR trainer_id = app_trainer_id()
);
CREATE POLICY trainer_domains_mutate ON trainer_domains FOR ALL USING (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
) WITH CHECK (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
);

ALTER TABLE trainer_branding ENABLE ROW LEVEL SECURITY;
ALTER TABLE trainer_branding FORCE ROW LEVEL SECURITY;

CREATE POLICY trainer_branding_select ON trainer_branding FOR SELECT USING (
  app_role() IN ('platform_admin', 'auth_system', 'public')
  OR trainer_id = app_trainer_id()
);
CREATE POLICY trainer_branding_mutate ON trainer_branding FOR ALL USING (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
) WITH CHECK (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
);

-- ============================================================
-- 2. USERS, AUTH & INVITES
-- ============================================================
-- Note: Auth endpoints run with app.role = 'auth_system' inside tightly scoped
-- authentication transactions so login/OAuth can look up credentials & sessions.

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;

CREATE POLICY users_isolation ON users FOR ALL USING (
  app_role() IN ('platform_admin', 'auth_system')
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
  OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND id = app_user_id())
) WITH CHECK (
  app_role() IN ('platform_admin', 'auth_system')
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
  OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND id = app_user_id())
);

ALTER TABLE oauth_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE oauth_accounts FORCE ROW LEVEL SECURITY;

CREATE POLICY oauth_accounts_isolation ON oauth_accounts FOR ALL USING (
  app_role() IN ('platform_admin', 'auth_system')
  OR user_id = app_user_id()
) WITH CHECK (
  app_role() IN ('platform_admin', 'auth_system')
  OR user_id = app_user_id()
);

ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions FORCE ROW LEVEL SECURITY;

CREATE POLICY sessions_isolation ON sessions FOR ALL USING (
  app_role() IN ('platform_admin', 'auth_system')
  OR user_id = app_user_id()
) WITH CHECK (
  app_role() IN ('platform_admin', 'auth_system')
  OR user_id = app_user_id()
);

ALTER TABLE oauth_exchange_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE oauth_exchange_codes FORCE ROW LEVEL SECURITY;

CREATE POLICY oauth_exchange_codes_isolation ON oauth_exchange_codes FOR ALL USING (
  app_role() IN ('platform_admin', 'auth_system')
) WITH CHECK (
  app_role() IN ('platform_admin', 'auth_system')
);

ALTER TABLE client_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_invites FORCE ROW LEVEL SECURITY;

CREATE POLICY client_invites_isolation ON client_invites FOR ALL USING (
  app_role() IN ('platform_admin', 'auth_system')
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
) WITH CHECK (
  app_role() IN ('platform_admin', 'auth_system')
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
);

ALTER TABLE client_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_profiles FORCE ROW LEVEL SECURITY;

CREATE POLICY client_profiles_isolation ON client_profiles FOR ALL USING (
  app_role() IN ('platform_admin', 'auth_system')
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
  OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND user_id = app_user_id())
) WITH CHECK (
  app_role() IN ('platform_admin', 'auth_system')
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
  OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND user_id = app_user_id())
);

-- ============================================================
-- 3. EXERCISE LIBRARY (GLOBAL + TRAINER CUSTOM) & OVERRIDES
-- ============================================================

ALTER TABLE exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE exercises FORCE ROW LEVEL SECURITY;

CREATE POLICY exercises_select ON exercises FOR SELECT USING (
  app_role() = 'platform_admin'
  OR (trainer_id IS NULL AND is_published = TRUE)
  OR trainer_id = app_trainer_id()
);
CREATE POLICY exercises_mutate ON exercises FOR ALL USING (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
) WITH CHECK (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
);

ALTER TABLE trainer_exercise_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE trainer_exercise_overrides FORCE ROW LEVEL SECURITY;

CREATE POLICY trainer_exercise_overrides_select ON trainer_exercise_overrides FOR SELECT USING (
  app_role() = 'platform_admin'
  OR trainer_id = app_trainer_id()
);
CREATE POLICY trainer_exercise_overrides_mutate ON trainer_exercise_overrides FOR ALL USING (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
) WITH CHECK (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
);

-- ============================================================
-- 4. WORKOUT SCHEMAS & TEMPLATES (TRAINER WRITES, CLIENT READS TENANT)
-- ============================================================

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'workout_schemas',
    'workout_schema_sections',
    'workout_schema_exercises',
    'checkin_templates'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR SELECT USING (app_role() = ''platform_admin'' OR trainer_id = app_trainer_id())',
      tbl || '_select', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING (app_role() = ''platform_admin'' OR (app_role() = ''trainer'' AND trainer_id = app_trainer_id())) WITH CHECK (app_role() = ''platform_admin'' OR (app_role() = ''trainer'' AND trainer_id = app_trainer_id()))',
      tbl || '_mutate', tbl
    );
  END LOOP;
END $$;

-- ============================================================
-- 5. CLIENT-OWNED DATA (TRAINER SEES ALL TENANT CLIENTS, CLIENT SEES OWN ONLY)
-- ============================================================

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'client_workout_assignments',
    'workout_sessions',
    'workout_set_logs',
    'client_habits',
    'habit_logs',
    'client_checkin_assignments',
    'checkin_submissions',
    'client_meals',
    'client_nutrition_targets',
    'nutrition_logs',
    'coach_notes',
    'messages',
    'progress_photos',
    'step_logs'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING (
         app_role() = ''platform_admin''
         OR (app_role() = ''trainer'' AND trainer_id = app_trainer_id())
         OR (app_role() = ''client'' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
       ) WITH CHECK (
         app_role() = ''platform_admin''
         OR (app_role() = ''trainer'' AND trainer_id = app_trainer_id())
         OR (app_role() = ''client'' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
       )',
      tbl || '_isolation', tbl
    );
  END LOOP;
END $$;

-- ============================================================
-- 6. FOODS (GLOBAL VERIFIED + TENANT/CLIENT CUSTOM) & RESOURCES (TENANT-WIDE OR CLIENT-SPECIFIC)
-- ============================================================

ALTER TABLE foods ENABLE ROW LEVEL SECURITY;
ALTER TABLE foods FORCE ROW LEVEL SECURITY;

CREATE POLICY foods_select ON foods FOR SELECT USING (
  app_role() = 'platform_admin'
  OR trainer_id IS NULL
  OR (trainer_id = app_trainer_id() AND (client_id IS NULL OR app_role() = 'trainer' OR client_id = app_user_id()))
);
CREATE POLICY foods_mutate ON foods FOR ALL USING (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
  OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
) WITH CHECK (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
  OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND client_id = app_user_id())
);

ALTER TABLE resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE resources FORCE ROW LEVEL SECURITY;

CREATE POLICY resources_select ON resources FOR SELECT USING (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
  OR (app_role() = 'client' AND trainer_id = app_trainer_id() AND (client_id IS NULL OR client_id = app_user_id()))
);
CREATE POLICY resources_mutate ON resources FOR ALL USING (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
) WITH CHECK (
  app_role() = 'platform_admin'
  OR (app_role() = 'trainer' AND trainer_id = app_trainer_id())
);
