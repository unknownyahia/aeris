-- The drones of a customer: own models, own codes, and a history of what changes about the drone itself.

-- ---------------------------------------------------------------------------------------------
-- Kinds of drones. An organisation enters its own, like its battery models (V13). Without an organisation, a model comes
-- with AERIS: everybody reads it, and nobody changes it.
ALTER TABLE product_model
    ADD COLUMN organisation_id uuid REFERENCES organisation (id),
    ADD COLUMN maker varchar(128),
    ADD COLUMN created_by uuid REFERENCES person (id),
    ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0);
-- The same drone twice in one list helps nobody. Two organisations may both have it, and neither learns that from a refusal.
CREATE UNIQUE INDEX uq_product_model_name ON product_model (organisation_id, plain_number(coalesce(maker, '')), plain_number(name)) WHERE organisation_id IS NOT NULL;

-- The models of all drones that this organisation has, had, or sees through a permission.
CREATE FUNCTION known_drone_models() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT DISTINCT d.product_model_id FROM (SELECT my_drones() AS id UNION SELECT former_drones()) k JOIN drone d ON d.id = k.id
$$;
ALTER TABLE product_model ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON product_model FOR SELECT USING (organisation_id IS NULL OR organisation_id = app_organisation() OR id IN (SELECT known_drone_models()));
CREATE POLICY add ON product_model FOR INSERT WITH CHECK (organisation_id = app_organisation() AND my_role() IN ('OWNER', 'FLEET_MANAGER', 'ASSESSOR'));
CREATE POLICY change ON product_model FOR UPDATE USING (organisation_id = app_organisation() AND my_role() IN ('OWNER', 'FLEET_MANAGER', 'ASSESSOR'));
-- Its places follow the model. `position` is the order in which people count them, because a code cannot say it:
-- BATTERY_2 would come before BATTERY_PRIMARY.
ALTER TABLE product_slot_definition ADD COLUMN position smallint NOT NULL DEFAULT 1 CHECK (position > 0);
UPDATE product_slot_definition s SET position = n.position FROM (
    SELECT product_model_id, slot_code, row_number() OVER (PARTITION BY product_model_id, expected_category ORDER BY length(slot_code), slot_code) AS position FROM product_slot_definition) n
 WHERE n.product_model_id = s.product_model_id AND n.slot_code = s.slot_code;
ALTER TABLE product_slot_definition ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON product_slot_definition FOR SELECT USING (product_model_id IN (SELECT id FROM product_model));
CREATE POLICY add ON product_slot_definition FOR INSERT WITH CHECK (product_model_id IN (SELECT id FROM product_model WHERE organisation_id = app_organisation()));
CREATE POLICY change ON product_slot_definition FOR UPDATE USING (product_model_id IN (SELECT id FROM product_model WHERE organisation_id = app_organisation()));
CREATE POLICY remove ON product_slot_definition FOR DELETE USING (product_model_id IN (SELECT id FROM product_model WHERE organisation_id = app_organisation()));

-- A model can get more places later. A place in which a part has been stays, because the history speaks of it.
CREATE FUNCTION used_places(model uuid) RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT DISTINCT i.slot_code::text FROM component_installation i JOIN drone d ON d.id = i.drone_id WHERE d.product_model_id = model
$$;
CREATE FUNCTION keep_used_places() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF OLD.slot_code IN (SELECT used_places(OLD.product_model_id)) THEN RAISE EXCEPTION 'A part has been in this place, so it stays' USING ERRCODE = 'restrict_violation'; END IF;
    RETURN OLD;
END $$;
CREATE TRIGGER keep_used_places BEFORE DELETE ON product_slot_definition FOR EACH ROW EXECUTE FUNCTION keep_used_places();

-- ---------------------------------------------------------------------------------------------
-- Each organisation gives its own codes, so two of them can both have an AX-01, and nobody learns that from a refusal.
ALTER TABLE drone ADD COLUMN coded_by uuid DEFAULT app_organisation() REFERENCES organisation (id);
UPDATE drone d SET coded_by = (SELECT c.owner_organisation_id FROM drone_custody c WHERE c.drone_id = d.id ORDER BY c.valid_from LIMIT 1);
DROP INDEX uq_drone_public_code_ci;
DROP INDEX uq_drone_serial_number_ci;
CREATE UNIQUE INDEX uq_drone_code ON drone (coded_by, lower(public_code)) NULLS NOT DISTINCT;
CREATE UNIQUE INDEX uq_drone_number ON drone (coded_by, product_model_id, lower(serial_number)) NULLS NOT DISTINCT;
-- Records that were loaded without an organisation get their place when somebody owns them.
CREATE FUNCTION drone_code_belongs_to_owner() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    UPDATE drone SET coded_by = NEW.owner_organisation_id WHERE id = NEW.drone_id AND coded_by IS NULL;
    RETURN NULL;
END $$;
CREATE TRIGGER code_belongs_to_owner AFTER INSERT ON drone_custody FOR EACH ROW EXECUTE FUNCTION drone_code_belongs_to_owner();

-- Nobody registers a drone of a model that they cannot see, and whoever works with some fleets only puts it into one of them.
DROP POLICY add ON drone;
CREATE POLICY add ON drone FOR INSERT WITH CHECK (app_organisation() IS NOT NULL AND product_model_id IN (SELECT id FROM product_model)
    AND (NOT EXISTS (SELECT 1 FROM my_fleet_limit()) OR fleet_id IN (SELECT my_fleet_limit())));

-- ---------------------------------------------------------------------------------------------
-- What changes about the drone itself: its code, a number that was typed wrong, its fleet, and that it is out of use. The
-- database writes this down, whoever makes the change. The reason comes with it, as `aeris.why`.
CREATE TABLE drone_change (
    id uuid PRIMARY KEY,
    drone_id uuid NOT NULL REFERENCES drone (id),
    kind varchar(16) NOT NULL CHECK (kind IN ('CODE', 'NUMBER', 'FLEET', 'OUT_OF_USE', 'BACK_IN_USE')),
    -- In the words of that day, because a fleet can get another name later. Empty: no fleet.
    before text,
    after text,
    reason text,
    organisation_id uuid REFERENCES organisation (id),
    changed_by uuid REFERENCES person (id),
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ix_drone_change_drone ON drone_change (drone_id);
CREATE TRIGGER drone_change_keeps_history BEFORE UPDATE OR DELETE ON drone_change FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
CREATE FUNCTION keep_drone_changes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    -- A guest with a permission may change parts of a drone, and not what the drone is.
    IF app_organisation() IS NOT NULL AND owner_of_drone(NEW.id) IS DISTINCT FROM app_organisation() THEN
        RAISE EXCEPTION 'Only the owner says what a drone is' USING ERRCODE = 'insufficient_privilege';
    END IF;
    INSERT INTO drone_change (id, drone_id, kind, before, after, reason, organisation_id, changed_by)
    SELECT gen_random_uuid(), NEW.id, c.kind, c.before, c.after, nullif(btrim(current_setting('aeris.why', true)), ''), app_organisation(), app_person()
      FROM (VALUES ('CODE', OLD.public_code::text, NEW.public_code::text, NEW.public_code IS DISTINCT FROM OLD.public_code),
                   ('NUMBER', OLD.serial_number, NEW.serial_number, NEW.serial_number IS DISTINCT FROM OLD.serial_number),
                   ('FLEET', (SELECT f.name FROM fleet f WHERE f.id = OLD.fleet_id), (SELECT f.name FROM fleet f WHERE f.id = NEW.fleet_id), NEW.fleet_id IS DISTINCT FROM OLD.fleet_id),
                   (CASE WHEN NEW.status = 'RETIRED' THEN 'OUT_OF_USE' ELSE 'BACK_IN_USE' END, NULL, NULL, (NEW.status = 'RETIRED') <> (OLD.status = 'RETIRED'))) AS c (kind, before, after, happened)
     WHERE c.happened;
    RETURN NULL;
END $$;
CREATE TRIGGER keep_drone_changes AFTER UPDATE ON drone FOR EACH ROW
    WHEN ((NEW.public_code, NEW.serial_number, NEW.status = 'RETIRED') IS DISTINCT FROM (OLD.public_code, OLD.serial_number, OLD.status = 'RETIRED') OR NEW.fleet_id IS DISTINCT FROM OLD.fleet_id)
    EXECUTE FUNCTION keep_drone_changes();
-- A new code belongs to whoever gives it. That can be another organisation than the first one, after a sale.
CREATE FUNCTION who_gave_the_code() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    NEW.coded_by := coalesce(app_organisation(), OLD.coded_by);
    RETURN NEW;
END $$;
CREATE TRIGGER who_gave_the_code BEFORE UPDATE OF public_code ON drone FOR EACH ROW WHEN (NEW.public_code IS DISTINCT FROM OLD.public_code) EXECUTE FUNCTION who_gave_the_code();

ALTER TABLE drone_change ENABLE ROW LEVEL SECURITY;
-- How an organisation sorts its drones into fleets is its own business, also after a sale.
CREATE POLICY see ON drone_change FOR SELECT USING ((kind <> 'FLEET' OR organisation_id = app_organisation())
    AND (drone_id IN (SELECT my_drones()) OR (drone_id IN (SELECT former_drones()) AND was_my_drone(drone_id, changed_at))));

-- ---------------------------------------------------------------------------------------------
-- The seals. What a drone is belongs to its protected history, not only what happened to it.
CREATE OR REPLACE FUNCTION record_fingerprint(t text, id uuid) RETURNS char(64) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE body jsonb; files jsonb; key text := CASE WHEN t IN ('maintenance_event', 'replacement_event', 'removal_event') THEN 'lifecycle_event_id' WHEN t = 'battery_unit' THEN 'component_instance_id' ELSE 'id' END;
BEGIN
    EXECUTE format('SELECT to_jsonb(r) FROM %I r WHERE r.%I = $1', t, key) INTO body USING id;
    IF t = 'evidence' THEN
        body := body || jsonb_build_object('values', (SELECT coalesce(jsonb_object_agg(v.property_code, jsonb_build_array(v.value, v.uncertainty)), '{}') FROM evidence_value v WHERE v.evidence_id = record_fingerprint.id));
        SELECT jsonb_agg(f.sha256 ORDER BY f.sha256) INTO files FROM evidence_file x JOIN stored_file f ON f.id = x.file_id WHERE x.evidence_id = record_fingerprint.id;
        IF files IS NOT NULL THEN body := body || jsonb_build_object('files', files); END IF;
    ELSIF t = 'part_assessment' THEN
        body := body || jsonb_build_object('evidence', (SELECT coalesce(jsonb_agg(a.evidence_id ORDER BY a.evidence_id), '[]') FROM part_assessment_evidence a WHERE a.assessment_id = record_fingerprint.id));
    ELSIF t = 'component_instance' THEN
        -- The version is a counter, and the serial number is a copy of a number that has its own seal.
        body := body - ARRAY['version', 'serial_number'];
    ELSIF t = 'drone' THEN
        -- Counters, and what changes often. Every change of the fleet or the state has its own record with its own seal.
        body := body - ARRAY['lifecycle_version', 'status', 'fleet_id'];
    END IF;
    RETURN sha256_hex(body::text);
END $$;
CREATE TRIGGER first_seal AFTER INSERT ON drone FOR EACH ROW EXECUTE FUNCTION seal_record('id', 'id');
CREATE TRIGGER first_seal_again AFTER UPDATE ON drone FOR EACH ROW
    WHEN ((NEW.product_model_id, NEW.public_code, NEW.serial_number, NEW.created_at) IS DISTINCT FROM (OLD.product_model_id, OLD.public_code, OLD.serial_number, OLD.created_at) OR NEW.coded_by IS DISTINCT FROM OLD.coded_by)
    EXECUTE FUNCTION seal_record('id', 'id');
CREATE TRIGGER seal AFTER INSERT ON drone_change FOR EACH ROW EXECUTE FUNCTION seal_record('drone_id', 'id');
-- Records that are older than this file get their seal now.
SELECT add_seal(id, 'drone', id) FROM drone ORDER BY created_at, id;

CREATE OR REPLACE FUNCTION records_without_seal(asset uuid) RETURNS TABLE (table_name text, record_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT r.source, r.id FROM (
        SELECT 'evidence' AS source, id FROM evidence WHERE component_instance_id = asset
        UNION ALL SELECT 'evidence_withdrawal', id FROM evidence_withdrawal WHERE component_instance_id = asset
        UNION ALL SELECT 'component_instance', id FROM component_instance WHERE id = asset
        UNION ALL SELECT 'part_assessment', id FROM part_assessment WHERE component_instance_id = asset
        UNION ALL SELECT 'part_custody', id FROM part_custody WHERE component_instance_id = asset
        UNION ALL SELECT 'part_identifier', id FROM part_identifier WHERE component_instance_id = asset
        UNION ALL SELECT 'part_identifier_change', id FROM part_identifier_change WHERE component_instance_id = asset
        UNION ALL SELECT 'part_label', id FROM part_label WHERE component_instance_id = asset AND voided_at IS NOT NULL
        UNION ALL SELECT 'electronics_change', id FROM electronics_change WHERE component_instance_id = asset
        UNION ALL SELECT 'battery_unit', component_instance_id FROM battery_unit WHERE component_instance_id = asset
        UNION ALL SELECT 'battery_unit_history', id FROM battery_unit_history WHERE component_instance_id = asset
        UNION ALL SELECT 'decision', id FROM decision WHERE component_instance_id = asset
        UNION ALL SELECT 'decision_basis', id FROM decision_basis WHERE component_instance_id = asset
        UNION ALL SELECT 'decision_opinion', id FROM decision_opinion WHERE component_instance_id = asset
        UNION ALL SELECT 'decision_outcome', o.id FROM decision d JOIN decision_outcome o ON o.decision_id = d.id WHERE d.component_instance_id = asset
        UNION ALL SELECT 'component_installation', id FROM component_installation WHERE component_instance_id = asset
        UNION ALL SELECT 'component_installation', id FROM component_installation WHERE drone_id = asset
        UNION ALL SELECT 'drone', id FROM drone WHERE id = asset
        UNION ALL SELECT 'drone_change', id FROM drone_change WHERE drone_id = asset
        UNION ALL SELECT 'drone_custody', id FROM drone_custody WHERE drone_id = asset
        UNION ALL SELECT 'lifecycle_event', id FROM lifecycle_event WHERE drone_id = asset
        UNION ALL SELECT 'maintenance_event', lifecycle_event_id FROM maintenance_event WHERE drone_id = asset
        UNION ALL SELECT 'replacement_event', lifecycle_event_id FROM replacement_event WHERE drone_id = asset
        UNION ALL SELECT 'removal_event', lifecycle_event_id FROM removal_event WHERE drone_id = asset) r
     WHERE NOT EXISTS (SELECT 1 FROM history_seal s WHERE s.record_id = r.id AND s.table_name = r.source AND s.asset_id = asset)
$$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION known_drone_models(), used_places(uuid), keep_used_places(), drone_code_belongs_to_owner(), keep_drone_changes(), who_gave_the_code() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION known_drone_models(), used_places(uuid) TO aeris_app;
    GRANT SELECT ON drone_change TO aeris_app;
    GRANT UPDATE (name, maker, version) ON product_model TO aeris_app;
    GRANT UPDATE (display_name, position), DELETE ON product_slot_definition TO aeris_app;
END $$;
