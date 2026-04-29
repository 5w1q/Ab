-- PostgreSQL initialization for Ab
-- Goal:
-- 1) create database: ab_prod
-- 2) create role/user: ab_app
-- 3) grant minimal privileges only on ab_prod
-- 4) keep old project database genimg untouched

-- Run this file with a superuser connection to postgres db:
-- psql -U postgres -d postgres -f server/scripts/init-ab-prod.sql

-- 1) create role if not exists
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ab_app') THEN
    CREATE ROLE ab_app LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD';
  ELSE
    ALTER ROLE ab_app WITH LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD';
  END IF;
END $$;

-- 2) create database if not exists (owned by ab_app)
-- NOTE: CREATE DATABASE cannot run inside DO/transaction block.
SELECT 'CREATE DATABASE ab_prod OWNER ab_app'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'ab_prod')
\gexec

-- 3) lock down and grant only what Ab needs on ab_prod
\connect ab_prod

REVOKE ALL ON DATABASE ab_prod FROM PUBLIC;
GRANT CONNECT, TEMP ON DATABASE ab_prod TO ab_app;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO ab_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ab_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ab_app;

-- Existing objects (safe even if none exist)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ab_app;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO ab_app;
