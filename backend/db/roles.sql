-- Run once by the database administrator, before the first migration.
-- Four users, so a mistake in the backend can never change the rules themselves.
--   aeris_owner      owns the tables, used only by Flyway
--   aeris_app        used by the backend, may not change tables and cannot skip row rules
--   aeris_retention  used only by the clean-up job
--   aeris_web        used by the website, sees only its own sessions
-- Passwords are generated at set-up time and are never written into this file.
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_owner') THEN CREATE ROLE aeris_owner LOGIN NOSUPERUSER NOBYPASSRLS; END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN CREATE ROLE aeris_app LOGIN NOSUPERUSER NOBYPASSRLS; END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_retention') THEN CREATE ROLE aeris_retention LOGIN NOSUPERUSER NOBYPASSRLS; END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_web') THEN CREATE ROLE aeris_web LOGIN NOSUPERUSER NOBYPASSRLS; END IF;
END $$;
-- One question of a person never keeps the database busy for long. The nightly jobs have their own user without this limit.
ALTER ROLE aeris_app SET statement_timeout = '30s';
ALTER ROLE aeris_app SET lock_timeout = '10s';
ALTER ROLE aeris_web SET statement_timeout = '8s';
