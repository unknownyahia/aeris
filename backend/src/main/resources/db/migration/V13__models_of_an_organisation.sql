-- Battery models that people enter themselves, every value with the document it stands in.

-- A model belongs to the organisation that entered it. Without one it stands in the shared list that comes with AERIS
-- (at the end of this file): everybody reads it, and nobody changes it.
ALTER TABLE component_type
    ADD COLUMN organisation_id uuid REFERENCES organisation (id),
    ADD COLUMN created_by uuid REFERENCES person (id),
    ADD COLUMN created_at timestamptz,
    ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0);
ALTER TABLE component_type ALTER COLUMN created_at SET DEFAULT clock_timestamp();
-- Two organisations may enter the same model. Neither learns from a refusal that the other one has it.
ALTER TABLE component_type DROP CONSTRAINT component_type_type_code_key;
CREATE UNIQUE INDEX uq_component_type_code ON component_type (organisation_id, lower(type_code)) NULLS NOT DISTINCT;

-- Not every maker says everything. What is missing stays empty, and nobody has to guess.
ALTER TABLE battery_model ALTER COLUMN chemistry DROP NOT NULL, ALTER COLUMN rated_energy_wh DROP NOT NULL, ALTER COLUMN mass_kg DROP NOT NULL;
-- Moves with every save, so a model whose sources alone have changed gets its line in the history too.
ALTER TABLE battery_model ADD COLUMN saved_at timestamptz NOT NULL DEFAULT clock_timestamp();

-- The types of all parts that this organisation has, had, or sees through a permission.
CREATE FUNCTION known_part_types() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT DISTINCT p.component_type_id FROM (SELECT my_parts() AS id UNION SELECT known_parts()) k JOIN component_instance p ON p.id = k.id
$$;

ALTER TABLE component_type ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON component_type FOR SELECT USING (organisation_id IS NULL OR organisation_id = app_organisation() OR id IN (SELECT known_part_types()));
CREATE POLICY add ON component_type FOR INSERT WITH CHECK (organisation_id = app_organisation() AND my_role() IN ('OWNER', 'FLEET_MANAGER', 'ASSESSOR'));
CREATE POLICY change ON component_type FOR UPDATE USING (organisation_id = app_organisation() AND my_role() IN ('OWNER', 'FLEET_MANAGER', 'ASSESSOR'));
-- The facts, their sources and their history follow the model.
ALTER TABLE battery_model ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON battery_model FOR SELECT USING (component_type_id IN (SELECT id FROM component_type));
CREATE POLICY add ON battery_model FOR INSERT WITH CHECK (component_type_id IN (SELECT id FROM component_type WHERE organisation_id = app_organisation()));
CREATE POLICY change ON battery_model FOR UPDATE USING (component_type_id IN (SELECT id FROM component_type WHERE organisation_id = app_organisation()));
ALTER TABLE battery_model_source ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON battery_model_source FOR SELECT USING (component_type_id IN (SELECT id FROM component_type));
CREATE POLICY add ON battery_model_source FOR INSERT WITH CHECK (component_type_id IN (SELECT id FROM component_type WHERE organisation_id = app_organisation()));
CREATE POLICY remove ON battery_model_source FOR DELETE USING (component_type_id IN (SELECT id FROM component_type WHERE organisation_id = app_organisation()));
ALTER TABLE battery_model_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON battery_model_history FOR SELECT USING (component_type_id IN (SELECT id FROM component_type));
-- Nobody registers a part of a model that they cannot see.
DROP POLICY add ON component_instance;
CREATE POLICY add ON component_instance FOR INSERT WITH CHECK (app_organisation() IS NOT NULL AND component_type_id IN (SELECT id FROM component_type));

-- The history keeps the whole model as it was: the facts, their sources, and the names of the model.
CREATE OR REPLACE FUNCTION keep_battery_model_history() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF NEW IS DISTINCT FROM OLD THEN
        INSERT INTO battery_model_history (component_type_id, changed_by, before)
        SELECT t.id, app_person(), to_jsonb(OLD) || jsonb_build_object(
                   'type', jsonb_build_object('code', t.type_code, 'name', t.name, 'maker', t.manufacturer, 'makerPartNumber', t.manufacturer_part_number),
                   'sources', (SELECT coalesce(jsonb_agg(to_jsonb(s) - 'component_type_id' ORDER BY s.field), '[]') FROM battery_model_source s WHERE s.component_type_id = t.id))
          FROM component_type t WHERE t.id = OLD.component_type_id;
    END IF;
    RETURN NULL;
END $$;

-- No value without its source. Checked at the end of the transaction, because facts and sources are written one after the other.
CREATE FUNCTION every_value_has_a_source() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE missing text;
BEGIN
    SELECT string_agg(v.field, ', ' ORDER BY v.field) INTO missing
      FROM battery_model m CROSS JOIN LATERAL (
             SELECT f.field FROM (VALUES ('chemistry', m.chemistry IS NOT NULL), ('cellsInSeries', m.cells_in_series IS NOT NULL),
                    ('nominalVoltageV', m.nominal_voltage_v IS NOT NULL), ('minimumVoltageV', m.minimum_voltage_v IS NOT NULL),
                    ('maximumVoltageV', m.maximum_voltage_v IS NOT NULL), ('ratedCapacityAh', m.rated_capacity_ah IS NOT NULL),
                    ('ratedEnergyWh', m.rated_energy_wh IS NOT NULL), ('massKg', m.mass_kg IS NOT NULL),
                    ('maximumDischargeA', m.maximum_discharge_a IS NOT NULL), ('expectedCycles', m.expected_cycles IS NOT NULL)) AS f (field, filled) WHERE f.filled
             UNION ALL SELECT 'publicFields.' || jsonb_object_keys(m.public_fields)
             UNION ALL SELECT 'restrictedFields.' || jsonb_object_keys(m.restricted_fields)) v
     WHERE m.component_type_id = coalesce(NEW.component_type_id, OLD.component_type_id)
       AND NOT EXISTS (SELECT 1 FROM battery_model_source s WHERE s.component_type_id = m.component_type_id AND s.field = v.field);
    IF missing IS NOT NULL THEN
        RAISE EXCEPTION 'Every value of a battery model needs its source. Missing: %', missing USING ERRCODE = 'check_violation';
    END IF;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER battery_model_has_sources AFTER INSERT OR UPDATE ON battery_model
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION every_value_has_a_source();
CREATE CONSTRAINT TRIGGER battery_model_keeps_sources AFTER DELETE ON battery_model_source
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION every_value_has_a_source();

-- When a rated capacity is corrected, the owner calculates again with every test, also with those that a repair shop wrote.
-- The shop had the protocol checked, and the owner cannot see that by itself. The answer is yes or no and nothing else.
CREATE FUNCTION protocol_was_trusted(test uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM evidence e JOIN protocol_activation a ON a.organisation_id = e.organisation_id AND a.protocol_code = e.protocol_code
                                                                      AND a.protocol_version = e.protocol_version WHERE e.id = test)
$$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION known_part_types(), every_value_has_a_source(), protocol_was_trusted(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION known_part_types(), protocol_was_trusted(uuid) TO aeris_app;
    -- The sources of today are replaced as a whole. The old ones stay in battery_model_history.
    GRANT DELETE ON battery_model_source TO aeris_app;
END $$;

-- ---------------------------------------------------------------------------------------------
-- The battery models that come with AERIS. Every organisation can use them, and only a migration changes them.
-- Every value was read on the maker's own page, on the day that stands next to it. What the maker does not say there is
-- empty here: no value from a shop, a forum or a calculation.
INSERT INTO component_type (id, type_code, name, category, manufacturer, manufacturer_part_number, description)
VALUES ('0199b3d1-0000-7000-8000-000000000160', 'DB2160', 'DJI DB2160', 'BATTERY', 'DJI', 'DB2160', 'Battery of the DJI FlyCart 100');
INSERT INTO battery_model (component_type_id, nominal_voltage_v, rated_capacity_ah, mass_kg) VALUES ('0199b3d1-0000-7000-8000-000000000160', 52, 41, 14.7);
INSERT INTO battery_model_source (component_type_id, field, document, stated_as, source_url, retrieved_on) VALUES
    ('0199b3d1-0000-7000-8000-000000000160', 'ratedCapacityAh', 'DJI FlyCart 100, page Specs', 'Capacity: 41 Ah', 'https://www.dji.com/flycart-100/specs', '2026-12-23'),
    ('0199b3d1-0000-7000-8000-000000000160', 'nominalVoltageV', 'DJI FlyCart 100, page Specs', 'Standard Voltage: 52 V', 'https://www.dji.com/flycart-100/specs', '2026-12-23'),
    ('0199b3d1-0000-7000-8000-000000000160', 'massKg', 'DJI FlyCart 100, page Specs', 'Weight: 14.7 ± 0.3 kg', 'https://www.dji.com/flycart-100/specs', '2026-12-23');
