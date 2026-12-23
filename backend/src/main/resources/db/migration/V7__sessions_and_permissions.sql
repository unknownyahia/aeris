-- The website's own sessions, and what each database user may do.

-- Sessions live in their own schema. The website user sees only this table, the backend user cannot see it.
CREATE SCHEMA web;
CREATE TABLE web.session (
    -- SHA-256 of the random cookie value. The cookie itself is never stored.
    id_sha256 char(64) PRIMARY KEY CHECK (id_sha256 ~ '^[0-9a-f]{64}$'),
    issuer text NOT NULL,
    subject text NOT NULL,
    -- Tokens, encrypted by the website (AES-256-GCM). The key is not in the database.
    tokens bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    last_seen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    ends_at timestamptz NOT NULL,
    CHECK (ends_at > created_at AND ends_at <= created_at + interval '24 hours')
);
CREATE INDEX ix_session_person ON web.session (issuer, subject);
CREATE INDEX ix_session_ends ON web.session (ends_at);

-- Runs only where roles.sql has been run.
DO $$
DECLARE t text;
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RAISE NOTICE 'aeris_app does not exist, no permissions given'; RETURN; END IF;
    GRANT USAGE ON SCHEMA public TO aeris_app, aeris_retention;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO aeris_app;
    GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO aeris_app;
    -- Every table can grow, except the seals, the custody rows and the reference lists: functions or migrations write those.
    FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('history_chain', 'history_seal', 'history_checkpoint', 'drone_custody', 'part_custody', 'evidence_property', 'battery_model_history', 'flyway_schema_history') LOOP
        EXECUTE format('GRANT INSERT ON %I TO aeris_app', t);
    END LOOP;
    -- Only tables with a real life cycle may be updated. No table may be deleted from or emptied.
    FOREACH t IN ARRAY ARRAY['organisation', 'person', 'membership', 'invitation', 'fleet', 'access_grant', 'drone', 'component_instance', 'component_installation', 'component_type',
        'evidence_source', 'test_protocol', 'battery_model', 'battery_unit', 'part_identifier', 'part_label', 'stored_file', 'import_batch', 'work_item'] LOOP
        EXECUTE format('GRANT UPDATE ON %I TO aeris_app', t);
    END LOOP;
    GRANT DELETE ON membership_fleet TO aeris_app;
    -- Functions that change ownership or read across organisations are for the backend only.
    REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
    GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO aeris_app;
    REVOKE EXECUTE ON FUNCTION take_history_checkpoint(), give_unowned_assets_to(uuid), files_to_remove(interval, integer), file_was_removed(uuid, text) FROM aeris_app;
    GRANT EXECUTE ON FUNCTION take_history_checkpoint(), history_slice(integer, integer), check_history(uuid), files_to_remove(interval, integer), file_was_removed(uuid, text) TO aeris_retention;
    GRANT SELECT, UPDATE (stored_outside_at, stored_outside_where) ON history_checkpoint TO aeris_retention;
    GRANT USAGE ON SCHEMA web TO aeris_web;
    GRANT SELECT, INSERT, UPDATE, DELETE ON web.session TO aeris_web;
END $$;
