-- Run as the bootstrap administrator, once per installation.
\set ON_ERROR_STOP on
\getenv owner_password PRECOGLY_OWNER_PASSWORD
\getenv app_password PRECOGLY_APP_PASSWORD

BEGIN;
CREATE ROLE precogly_owner LOGIN PASSWORD :'owner_password';
CREATE ROLE precogly_app LOGIN PASSWORD :'app_password';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO precogly_owner;
GRANT USAGE ON SCHEMA public TO precogly_app;
COMMIT;
