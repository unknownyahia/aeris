-- What may be removed at night, what a person has to look at, and how long AERIS was there.

-- ---------------------------------------------------------------------------------------------
-- The clean-up. Its rules stand here and not in the program, so a mistake in the program cannot remove more. The user of
-- the nightly jobs cannot read or empty these tables in any other way.
CREATE FUNCTION remove_expired(at_most integer) RETURNS TABLE (what text, removed integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    what := 'answers'; -- kept for two days, so a request that comes twice gets the same answer
    DELETE FROM answered_request a WHERE a.ctid IN (SELECT ctid FROM answered_request WHERE created_at < now() - interval '2 days' LIMIT at_most);
    GET DIAGNOSTICS removed = ROW_COUNT; RETURN NEXT;
    what := 'invitations'; -- the e-mail address of somebody who never came
    DELETE FROM invitation i WHERE i.accepted_at IS NULL AND i.expires_at < now() - interval '30 days';
    GET DIAGNOSTICS removed = ROW_COUNT; RETURN NEXT;
END $$;

-- ---------------------------------------------------------------------------------------------
-- Something is wrong and a person has to know. One open row per rule, so everybody is told once and not every minute.
CREATE TABLE system_alert (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rule varchar(64) NOT NULL,
    detail text NOT NULL,
    -- What exactly was told. Something else under the same rule is news again.
    about text NOT NULL DEFAULT '',
    since timestamptz NOT NULL DEFAULT clock_timestamp(),
    told_at timestamptz,
    over_at timestamptz,
    CHECK (over_at IS NULL OR over_at >= since)
);
CREATE UNIQUE INDEX uq_system_alert_open ON system_alert (rule) WHERE over_at IS NULL;

-- How many minutes of a day AERIS was ready for people. Minutes that are missing were not watched, for example because the
-- computer was off.
CREATE TABLE uptime_day (
    day date PRIMARY KEY,
    minutes_ready integer NOT NULL DEFAULT 0 CHECK (minutes_ready >= 0),
    minutes_not_ready integer NOT NULL DEFAULT 0 CHECK (minutes_not_ready >= 0),
    last_minute timestamptz NOT NULL
);

-- Numbers for the one who runs AERIS. They say how much and how old, never what.
-- The number of records in every table, to compare a copy with the original.
CREATE FUNCTION records_per_table() RETURNS TABLE (table_name text, records bigint) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t record;
BEGIN
    FOR t IN SELECT c.relname FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' ORDER BY c.relname LOOP
        table_name := t.relname;
        EXECUTE format('SELECT count(*) FROM %I', t.relname) INTO records;
        RETURN NEXT;
    END LOOP;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_retention') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION remove_expired(integer), records_per_table() FROM PUBLIC;
    REVOKE SELECT, DELETE ON answered_request FROM aeris_retention;
    GRANT EXECUTE ON FUNCTION remove_expired(integer), records_per_table() TO aeris_retention;
    GRANT SELECT, INSERT, UPDATE ON system_alert, uptime_day TO aeris_retention;
END $$;
