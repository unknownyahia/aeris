-- Who is asking, requests that may come twice, and jobs that have no person.

-- A demo organisation shows simulated records. Only the administrator can make one, never the backend.
ALTER TABLE organisation ADD COLUMN demo boolean NOT NULL DEFAULT false;

-- The one question at the start of every request: which person is this account, and where does it belong?
-- One row per organisation, or a single row without an organisation. A closed organisation does not count.
CREATE FUNCTION who_is_asking(new_id uuid, account_issuer text, account_subject text, full_name text, mail text)
RETURNS TABLE (person_id uuid, organisation_id uuid, organisation_name text, role text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE who uuid := sign_in_person(new_id, account_issuer, account_subject, full_name, mail);
BEGIN
    RETURN QUERY SELECT who, o.id, o.name::text, m.role::text
      FROM (SELECT 1) AS always LEFT JOIN (membership m JOIN organisation o ON o.id = m.organisation_id AND o.status = 'ACTIVE') ON m.person_id = who AND m.ended_at IS NULL
     ORDER BY o.name, o.id;
END $$;

-- A new role is a new row, so everyone can see later who had which role, and since when.
CREATE FUNCTION change_role(member uuid, new_id uuid, new_role text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m membership;
BEGIN
    IF my_role() IS DISTINCT FROM 'OWNER' THEN RAISE EXCEPTION 'Only an owner changes roles' USING ERRCODE = 'insufficient_privilege'; END IF;
    SELECT * INTO m FROM membership WHERE id = member AND organisation_id = app_organisation() AND ended_at IS NULL FOR UPDATE;
    IF m.id IS NULL THEN RAISE EXCEPTION 'No such member' USING ERRCODE = 'no_data_found'; END IF;
    UPDATE membership SET ended_at = clock_timestamp(), ended_by = app_person() WHERE id = member;
    INSERT INTO membership (id, organisation_id, person_id, role, granted_by) VALUES (new_id, m.organisation_id, m.person_id, new_role, app_person());
    INSERT INTO membership_fleet (membership_id, fleet_id) SELECT new_id, fleet_id FROM membership_fleet WHERE membership_id = member;
END $$;

-- A request that creates something may arrive twice, for example after a lost connection. The second one gets the first answer.
CREATE TABLE answered_request (
    person_id uuid NOT NULL REFERENCES person (id),
    key varchar(128) NOT NULL CHECK (length(key) >= 8),
    operation varchar(64) NOT NULL,
    request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[0-9a-f]{64}$'),
    answer jsonb,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (person_id, key)
);
CREATE INDEX ix_answered_request_age ON answered_request (created_at);
ALTER TABLE answered_request ENABLE ROW LEVEL SECURITY;
CREATE POLICY mine ON answered_request USING (person_id = app_person()) WITH CHECK (person_id = app_person());

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    -- The backend may change the facts about an organisation, but not whether it is a demo.
    REVOKE UPDATE ON organisation FROM aeris_app;
    GRANT UPDATE (name, kind, country_code, status) ON organisation TO aeris_app;
    GRANT SELECT, INSERT, UPDATE (answer) ON answered_request TO aeris_app;
    GRANT SELECT, DELETE ON answered_request TO aeris_retention;
    REVOKE EXECUTE ON FUNCTION who_is_asking(uuid, text, text, text, text), change_role(uuid, uuid, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION who_is_asking(uuid, text, text, text, text), change_role(uuid, uuid, text) TO aeris_app;
END $$;
