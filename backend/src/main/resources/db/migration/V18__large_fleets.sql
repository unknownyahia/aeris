-- What "aeris measure" found with 1,500 batteries and 15,000 tests (docs/learning/mistakes.md, 19): the list of batteries
-- needed seven seconds. It asked for every battery alone who owns it, and it read all results to find the one of a test.

CREATE INDEX ix_part_assessment_evidence_test ON part_assessment_evidence (evidence_id);
CREATE INDEX ix_work_item_part ON work_item (component_instance_id) WHERE status = 'OPEN';

-- Who owns and who holds the parts that somebody may see, all in one answer. custody_of_part(...) stays for one part.
CREATE FUNCTION custody_of_my_parts() RETURNS TABLE (component_instance_id uuid, owner_organisation_id uuid, holder_organisation_id uuid, valid_from timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.component_instance_id, c.owner_organisation_id, c.holder_organisation_id, c.valid_from FROM part_custody c
     WHERE c.valid_to IS NULL AND c.component_instance_id IN (SELECT my_parts())
$$;

-- Nearly every row rule asks one of these, up to forty times for one page. They answer the same as before. But who is
-- asking was worked out again for every row, and sets were built inside sets.
CREATE OR REPLACE FUNCTION my_own_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.component_instance_id FROM part_custody c
     WHERE (c.owner_organisation_id = (SELECT app_organisation()) OR c.holder_organisation_id = (SELECT app_organisation())) AND c.valid_to IS NULL
       AND ((SELECT NOT EXISTS (SELECT 1 FROM my_fleet_limit()))
            OR NOT EXISTS (SELECT 1 FROM component_installation i WHERE i.component_instance_id = c.component_instance_id AND i.valid_to IS NULL AND i.drone_id NOT IN (SELECT my_drones())))
$$;
CREATE OR REPLACE FUNCTION my_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.component_instance_id FROM part_custody c
     WHERE (c.owner_organisation_id = (SELECT app_organisation()) OR c.holder_organisation_id = (SELECT app_organisation())) AND c.valid_to IS NULL
       AND ((SELECT NOT EXISTS (SELECT 1 FROM my_fleet_limit()))
            OR NOT EXISTS (SELECT 1 FROM component_installation i WHERE i.component_instance_id = c.component_instance_id AND i.valid_to IS NULL AND i.drone_id NOT IN (SELECT my_drones())))
    UNION ALL
    SELECT g.component_instance_id FROM access_grant g
     WHERE g.grantee_organisation_id = (SELECT app_organisation()) AND g.component_instance_id IS NOT NULL
       AND g.revoked_at IS NULL AND now() >= g.valid_from AND now() < g.valid_to
$$;
CREATE OR REPLACE FUNCTION my_drones() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.drone_id FROM drone_custody c
     WHERE c.owner_organisation_id = (SELECT app_organisation()) AND c.valid_to IS NULL
       AND ((SELECT NOT EXISTS (SELECT 1 FROM my_fleet_limit())) OR c.drone_id IN (SELECT d.id FROM drone d WHERE d.fleet_id IN (SELECT my_fleet_limit())))
    UNION ALL
    SELECT g.drone_id FROM access_grant g
     WHERE g.grantee_organisation_id = (SELECT app_organisation()) AND g.drone_id IS NOT NULL
       AND g.revoked_at IS NULL AND now() >= g.valid_from AND now() < g.valid_to
$$;
CREATE OR REPLACE FUNCTION known_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.component_instance_id FROM part_custody c WHERE c.owner_organisation_id = (SELECT app_organisation()) OR c.holder_organisation_id = (SELECT app_organisation())
    UNION
    SELECT i.component_instance_id FROM drone_custody c JOIN component_installation i ON i.drone_id = c.drone_id AND i.valid_range && c.valid_range
     WHERE c.owner_organisation_id = (SELECT app_organisation())
    UNION
    SELECT e.component_instance_id FROM evidence e WHERE e.organisation_id = (SELECT app_organisation())
$$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION custody_of_my_parts() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION custody_of_my_parts() TO aeris_app;
END $$;
