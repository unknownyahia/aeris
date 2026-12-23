-- The same rules as before, with much less work for each question.
--
-- Until now, every rule listed all batteries of the organisation first, and then looked whether the one battery is among
-- them. With 1,600 batteries that takes two to ten milliseconds, and one page asks sixty times. Now a rule looks at the
-- one battery first. Only when that gives no answer, it goes the long way as before. So nobody sees more than before, and
-- nobody sees less: the short way opens only what the long way opens too. rules.sql compares both.

CREATE UNIQUE INDEX uq_part_custody_now ON part_custody (component_instance_id) WHERE valid_to IS NULL;
CREATE UNIQUE INDEX uq_drone_custody_now ON drone_custody (drone_id) WHERE valid_to IS NULL;
CREATE INDEX ix_component_instance_type ON component_instance (component_type_id);
CREATE INDEX ix_evidence_newest ON evidence (component_instance_id, observed_at DESC, recorded_at DESC) WHERE kind = 'CAPACITY_TEST';

-- ---------------------------------------------------------------------------------------------
-- One battery, one drone. The answers are those of my_parts() and my_drones().
CREATE FUNCTION sees_all_fleets() RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    RETURN NOT EXISTS (SELECT 1 FROM membership m JOIN membership_fleet f ON f.membership_id = m.id
                        WHERE m.organisation_id = app_organisation() AND m.person_id = app_person() AND m.ended_at IS NULL);
END $$;
CREATE FUNCTION is_my_drone(d uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM drone_custody c WHERE c.drone_id = d AND c.valid_to IS NULL AND c.owner_organisation_id = app_organisation())
       AND (sees_all_fleets() OR EXISTS (SELECT 1 FROM drone x WHERE x.id = d AND x.fleet_id IN (SELECT my_fleet_limit()))) THEN RETURN true; END IF;
    RETURN EXISTS (SELECT 1 FROM access_grant g WHERE g.drone_id = d AND g.grantee_organisation_id = app_organisation()
                      AND g.revoked_at IS NULL AND now() >= g.valid_from AND now() < g.valid_to);
END $$;
-- In hand or owned. With `lent`, also a part that somebody lets us see.
CREATE FUNCTION is_my_part(p uuid, lent boolean DEFAULT true) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM part_custody c WHERE c.component_instance_id = p AND c.valid_to IS NULL AND app_organisation() IN (c.owner_organisation_id, c.holder_organisation_id))
       AND (sees_all_fleets() OR NOT EXISTS (SELECT 1 FROM component_installation i WHERE i.component_instance_id = p AND i.valid_to IS NULL AND NOT is_my_drone(i.drone_id))) THEN RETURN true; END IF;
    RETURN lent AND EXISTS (SELECT 1 FROM access_grant g WHERE g.component_instance_id = p AND g.grantee_organisation_id = app_organisation()
                               AND g.revoked_at IS NULL AND now() >= g.valid_from AND now() < g.valid_to);
END $$;

-- The lists, as before. Only the question about the fleets is asked faster.
CREATE OR REPLACE FUNCTION my_own_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.component_instance_id FROM part_custody c
     WHERE (c.owner_organisation_id = (SELECT app_organisation()) OR c.holder_organisation_id = (SELECT app_organisation())) AND c.valid_to IS NULL
       AND ((SELECT sees_all_fleets())
            OR NOT EXISTS (SELECT 1 FROM component_installation i WHERE i.component_instance_id = c.component_instance_id AND i.valid_to IS NULL AND i.drone_id NOT IN (SELECT my_drones())))
$$;
CREATE OR REPLACE FUNCTION my_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.component_instance_id FROM part_custody c
     WHERE (c.owner_organisation_id = (SELECT app_organisation()) OR c.holder_organisation_id = (SELECT app_organisation())) AND c.valid_to IS NULL
       AND ((SELECT sees_all_fleets())
            OR NOT EXISTS (SELECT 1 FROM component_installation i WHERE i.component_instance_id = c.component_instance_id AND i.valid_to IS NULL AND i.drone_id NOT IN (SELECT my_drones())))
    UNION ALL
    SELECT g.component_instance_id FROM access_grant g
     WHERE g.grantee_organisation_id = (SELECT app_organisation()) AND g.component_instance_id IS NOT NULL
       AND g.revoked_at IS NULL AND now() >= g.valid_from AND now() < g.valid_to
$$;
CREATE OR REPLACE FUNCTION hidden_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT i.component_instance_id FROM component_installation i JOIN drone_custody c ON c.drone_id = i.drone_id AND c.valid_to IS NULL
     WHERE i.valid_to IS NULL AND c.owner_organisation_id = app_organisation() AND NOT (SELECT sees_all_fleets()) AND i.drone_id NOT IN (SELECT my_drones())
$$;
-- All parts that we may see today, with the little that every list needs of all of them: to count, to sort and to find. The
-- drone is empty when we may not see it.
CREATE FUNCTION my_parts_in_short()
RETURNS TABLE (id uuid, public_code text, category text, retired boolean, drone_id uuid, owner_organisation_id uuid, holder_organisation_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT p.id, p.public_code, t.category, p.status = 'RETIRED',
           CASE WHEN i.drone_id IN (SELECT my_drones()) OR (i.drone_id IN (SELECT former_drones()) AND was_my_drone(i.drone_id, i.valid_from)) THEN i.drone_id END,
           c.owner_organisation_id, c.holder_organisation_id
      FROM part_custody c JOIN component_instance p ON p.id = c.component_instance_id JOIN component_type t ON t.id = p.component_type_id
      LEFT JOIN component_installation i ON i.component_instance_id = p.id AND i.valid_to IS NULL
     WHERE c.valid_to IS NULL AND c.component_instance_id IN (SELECT my_parts())
$$;
-- How many parts of each model we own or have in hand.
CREATE FUNCTION my_parts_by_type() RETURNS TABLE (component_type_id uuid, parts bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT p.component_type_id, count(*) FROM my_own_parts() AS mine (id) JOIN component_instance p ON p.id = mine.id GROUP BY p.component_type_id
$$;
-- Questions about one part.
CREATE OR REPLACE FUNCTION custody_of_part(p uuid) RETURNS TABLE (owner_organisation_id uuid, holder_organisation_id uuid, valid_from timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.owner_organisation_id, c.holder_organisation_id, c.valid_from FROM part_custody c
     WHERE c.component_instance_id = p AND c.valid_to IS NULL AND is_my_part(p)
$$;
CREATE OR REPLACE FUNCTION past_of_part(p uuid)
RETURNS TABLE (id uuid, owner_organisation_id uuid, holder_organisation_id uuid, valid_from timestamptz, valid_to timestamptz, reason text, recorded_by uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.id, c.owner_organisation_id, c.holder_organisation_id, c.valid_from, c.valid_to,
           CASE WHEN app_organisation() IN (c.owner_organisation_id, c.holder_organisation_id) THEN c.reason END, c.recorded_by
      FROM part_custody c WHERE c.component_instance_id = p AND (is_my_part(p, false) OR (c.valid_to IS NULL AND is_my_part(p)))
$$;
CREATE OR REPLACE FUNCTION installations_of_part(p uuid)
RETURNS TABLE (id uuid, drone_id uuid, slot_code text, valid_from timestamptz, valid_to timestamptz, installed_lifecycle_version bigint, removed_lifecycle_version bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT i.id, CASE WHEN is_my_drone(i.drone_id) OR (i.drone_id IN (SELECT former_drones()) AND was_my_drone(i.drone_id, i.valid_from)) THEN i.drone_id END,
           i.slot_code, i.valid_from, i.valid_to, i.installed_lifecycle_version, i.removed_lifecycle_version
      FROM component_installation i WHERE i.component_instance_id = p AND is_my_part(p)
$$;

-- ---------------------------------------------------------------------------------------------
-- The database chooses its way for a question by how many rows it believes to be there, and it counts them once a minute. In
-- that minute after a file with 10,000 tests, it would still walk as if there were none, and needs minutes for a question
-- that takes a second. So whoever brings or removes so much lets it count at once, and every kept way is chosen anew.
CREATE FUNCTION count_anew() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['evidence', 'evidence_value', 'evidence_withdrawal', 'evidence_import', 'import_refusal', 'part_assessment', 'part_assessment_evidence',
                             'component_instance', 'part_identifier', 'part_custody', 'history_seal', 'work_item'] LOOP
        EXECUTE format('ANALYZE %I', t);
    END LOOP;
END $$;

-- ---------------------------------------------------------------------------------------------
-- The rules for reading. `part` and `drone` say the same everywhere: the short way first, and then the long one.
DO $$
DECLARE
    part CONSTANT text := '((SELECT sees_all_fleets()) AND EXISTS (SELECT 1 FROM part_custody mine WHERE mine.component_instance_id = %1$s AND mine.valid_to IS NULL) OR %1$s IN (SELECT my_parts()))';
    drone CONSTANT text := '((SELECT sees_all_fleets()) AND EXISTS (SELECT 1 FROM drone_custody mine WHERE mine.drone_id = %1$s AND mine.valid_to IS NULL) OR %1$s IN (SELECT my_drones()))';
    shown CONSTANT text := '((SELECT sees_all_fleets()) OR %1$s NOT IN (SELECT hidden_parts()))';
    t text;
BEGIN
    -- part_custody shows only lines of the own organisation, as owner or as holder, and drone_custody only those as owner.
    FOREACH t IN ARRAY ARRAY['battery_unit', 'battery_unit_history', 'electronics_change', 'part_label'] LOOP
        EXECUTE format('ALTER POLICY see ON %I USING (%s)', t, format(part, t || '.component_instance_id'));
    END LOOP;
    EXECUTE format('ALTER POLICY see ON component_instance USING (%s OR id IN (SELECT known_parts()))', format(part, 'component_instance.id'));
    FOREACH t IN ARRAY ARRAY['part_identifier', 'part_identifier_change'] LOOP
        EXECUTE format('ALTER POLICY see ON %I USING (%s OR component_instance_id IN (SELECT known_parts()))', t, format(part, t || '.component_instance_id'));
    END LOOP;
    EXECUTE format('ALTER POLICY see ON drone USING (%s OR id IN (SELECT former_drones()))', format(drone, 'drone.id'));
    EXECUTE format('ALTER POLICY see ON component_installation USING (%s OR (drone_id IN (SELECT former_drones()) AND was_my_drone(drone_id, valid_from)))', format(drone, 'component_installation.drone_id'));
    EXECUTE format('ALTER POLICY see ON lifecycle_event USING (%s OR (drone_id IN (SELECT former_drones()) AND was_my_drone(drone_id, effective_at)))', format(drone, 'lifecycle_event.drone_id'));
    EXECUTE format('ALTER POLICY see ON drone_change USING ((kind <> ''FLEET'' OR organisation_id = (SELECT app_organisation())) AND (%s OR (drone_id IN (SELECT former_drones()) AND was_my_drone(drone_id, changed_at))))',
                   format(drone, 'drone_change.drone_id'));
    FOREACH t IN ARRAY ARRAY['history_chain', 'history_seal'] LOOP
        EXECUTE format('ALTER POLICY see ON %I USING (%s OR %s)', t, format(part, t || '.asset_id'), format(drone, t || '.asset_id'));
    END LOOP;
    EXECUTE format('ALTER POLICY see ON evidence USING (%s AND (organisation_id = (SELECT app_organisation()) OR %s OR (component_instance_id IN (SELECT former_parts()) AND was_my_part(component_instance_id, observed_at))))',
                   format(shown, 'component_instance_id'), format(part, 'evidence.component_instance_id'));
    EXECUTE format('ALTER POLICY see ON part_assessment USING (%s AND (organisation_id = (SELECT app_organisation()) OR %s OR (component_instance_id IN (SELECT former_parts()) AND was_my_part(component_instance_id, assessed_at))))',
                   format(shown, 'component_instance_id'), format(part, 'part_assessment.component_instance_id'));
    EXECUTE format('ALTER POLICY see ON decision USING (%s AND (organisation_id = (SELECT app_organisation()) OR component_instance_id IN (SELECT parts_i_own())))', format(shown, 'component_instance_id'));
    EXECUTE format('ALTER POLICY mine ON work_item USING (organisation_id = (SELECT app_organisation()) AND (component_instance_id IS NULL OR %s))', format(shown, 'component_instance_id'));
    -- A child asks for its own parent, and not for the list of all of them.
    FOREACH t IN ARRAY ARRAY['battery_model', 'battery_model_source', 'battery_model_history'] LOOP
        EXECUTE format('ALTER POLICY see ON %1$I USING (EXISTS (SELECT 1 FROM component_type t WHERE t.id = %1$I.component_type_id))', t);
    END LOOP;
    ALTER POLICY see ON product_slot_definition USING (EXISTS (SELECT 1 FROM product_model m WHERE m.id = product_slot_definition.product_model_id));
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION count_anew(), sees_all_fleets(), is_my_drone(uuid), is_my_part(uuid, boolean), my_parts_in_short(), my_parts_by_type() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION count_anew(), sees_all_fleets(), is_my_drone(uuid), is_my_part(uuid, boolean), my_parts_in_short(), my_parts_by_type() TO aeris_app;
END $$;
