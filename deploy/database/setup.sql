-- Runs at every "aeris start", as the administrator, inside the database container. Running it again changes nothing.
-- "aeris start" sends the passwords (as variables) and backend/db/roles.sql in front of this file through
-- standard input, so no password appears in a command line or in a log.
SELECT 'CREATE ROLE aeris_sign_in LOGIN NOSUPERUSER' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_sign_in') \gexec
ALTER ROLE aeris_owner PASSWORD :'owner';
ALTER ROLE aeris_app PASSWORD :'app';
ALTER ROLE aeris_web PASSWORD :'web';
ALTER ROLE aeris_retention PASSWORD :'retention';
ALTER ROLE aeris_sign_in PASSWORD :'sign_in';
SELECT 'CREATE DATABASE aeris OWNER aeris_owner' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'aeris') \gexec
SELECT 'CREATE DATABASE aeris_sign_in OWNER aeris_sign_in' WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'aeris_sign_in') \gexec
REVOKE ALL ON DATABASE aeris, aeris_sign_in, postgres, template1 FROM PUBLIC;
GRANT CONNECT ON DATABASE aeris TO aeris_owner, aeris_app, aeris_web, aeris_retention;
GRANT CONNECT ON DATABASE aeris_sign_in TO aeris_sign_in;
\connect aeris
ALTER SCHEMA public OWNER TO aeris_owner;
