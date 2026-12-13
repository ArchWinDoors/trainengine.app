-- ============================================================
-- Train Engine — PostgreSQL Role & Database Initialization
-- Run ONCE as the postgres superuser on your server:
--   psql -U postgres -v ON_ERROR_STOP=1 -v migrator_pw=STRONG_PW_1 -v app_pw=STRONG_PW_2 -f infra/postgres/init-roles.sql
-- ============================================================

-- 1. Schema owner / migrator role (used ONLY by `npm run db:migrate`)
SELECT format(
  'CREATE ROLE trainengine_migrator WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE',
  :'migrator_pw'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainengine_migrator')\gexec

-- 2. Runtime API role — explicitly NOSUPERUSER and NOBYPASSRLS so Row-Level Security
--    is strictly enforced by PostgreSQL on every single request.
SELECT format(
  'CREATE ROLE trainengine_app WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS',
  :'app_pw'
)
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'trainengine_app')\gexec

-- 3. Create database owned by trainengine_migrator
SELECT 'CREATE DATABASE trainengine OWNER trainengine_migrator ENCODING ''UTF8'''
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'trainengine')\gexec

\connect trainengine

-- Enable pgcrypto as superuser (migrator does not need superuser afterward)
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Harden public schema privileges
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO trainengine_migrator;
GRANT USAGE ON SCHEMA public TO trainengine_app;

-- Default privileges so tables/sequences created by trainengine_migrator are usable by trainengine_app
ALTER DEFAULT PRIVILEGES FOR ROLE trainengine_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO trainengine_app;

ALTER DEFAULT PRIVILEGES FOR ROLE trainengine_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO trainengine_app;

ALTER DEFAULT PRIVILEGES FOR ROLE trainengine_migrator IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO trainengine_app;
