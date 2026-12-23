-- The code on the sticker opens the right page, for years. One label of a part works at a time: when it is lost
-- or nobody can read it, a new one takes its place, and the old one opens nothing any more.
ALTER TABLE part_label
    ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid(), -- its number in the sealed history, which knows only such numbers
    ADD COLUMN voided_by uuid REFERENCES person (id),
    ADD CONSTRAINT part_label_id_key UNIQUE (id),
    ADD CONSTRAINT part_label_ended CHECK (num_nonnulls(voided_at, voided_by, void_reason) IN (0, 3) AND char_length(btrim(void_reason)) >= 3);
CREATE UNIQUE INDEX one_label_works ON part_label (component_instance_id) WHERE voided_at IS NULL;

CREATE FUNCTION label_ends_once() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE its_end CONSTANT text[] := ARRAY['voided_at', 'voided_by', 'void_reason'];
BEGIN
    IF TG_OP = 'DELETE' OR OLD.voided_at IS NOT NULL OR to_jsonb(NEW) - its_end IS DISTINCT FROM to_jsonb(OLD) - its_end THEN
        RAISE EXCEPTION 'part_label keeps history: a label ends once, and nothing else of it changes' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER label_ends_once BEFORE UPDATE OR DELETE ON part_label FOR EACH ROW EXECUTE FUNCTION label_ends_once();
-- That a label was replaced, by whom and why, belongs to the protected history of the part.
CREATE TRIGGER seal AFTER UPDATE ON part_label FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');

-- What stands on a battery is said by its owner or by whoever has it in hand, and not by a guest who may test it.
DROP POLICY add ON part_label;
CREATE POLICY add ON part_label FOR INSERT WITH CHECK (component_instance_id IN (SELECT my_own_parts()));
DROP POLICY change ON part_label;
CREATE POLICY change ON part_label FOR UPDATE USING (component_instance_id IN (SELECT my_own_parts()));

-- ---------------------------------------------------------------------------------------------
-- What anyone may see after scanning a label. New here: the documents that the EU Batteries Regulation makes public
-- (Annex XIII, point 1). Still nothing about this one battery: no health, no owner, no number of the maker, no day.
CREATE OR REPLACE FUNCTION public_passport(label char(26)) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT jsonb_strip_nulls(jsonb_build_object(
        'partCode', p.public_code, 'type', t.name, 'maker', t.manufacturer, 'partNumber', t.manufacturer_part_number, 'category', t.category,
        'chemistry', m.chemistry, 'nominalVoltageV', trim_scale(m.nominal_voltage_v), 'minimumVoltageV', trim_scale(m.minimum_voltage_v),
        'maximumVoltageV', trim_scale(m.maximum_voltage_v), 'ratedCapacityAh', trim_scale(m.rated_capacity_ah), 'ratedEnergyWh', trim_scale(m.rated_energy_wh),
        'massKg', trim_scale(m.mass_kg), 'expectedCycles', m.expected_cycles, 'modelFields', nullif(m.public_fields, '{}'), 'retired', (p.status = 'RETIRED'),
        'documents', (SELECT jsonb_agg(jsonb_build_object('kind', d.kind, 'fileId', f.id, 'name', f.original_name) ORDER BY d.kind, d.added_at, f.id)
                        FROM model_document d JOIN stored_file f ON f.id = d.file_id
                       WHERE d.component_type_id = t.id AND d.access_level = 'PUBLIC' AND d.removed_at IS NULL AND f.scan_status = 'CLEAN' AND f.removed_at IS NULL)))
    FROM part_label l JOIN component_instance p ON p.id = l.component_instance_id JOIN component_type t ON t.id = p.component_type_id
    LEFT JOIN battery_model m ON m.component_type_id = t.id
    WHERE l.token = label AND l.voided_at IS NULL
$$;
-- One of these documents. Only together with a label that works and leads to a battery of this model.
CREATE FUNCTION public_document(label char(26), file uuid) RETURNS TABLE (storage_key uuid, sha256 text, media_type text, original_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT f.storage_key, f.sha256, f.media_type, f.original_name
      FROM part_label l JOIN component_instance p ON p.id = l.component_instance_id JOIN model_document d ON d.component_type_id = p.component_type_id JOIN stored_file f ON f.id = d.file_id
     WHERE l.token = label AND l.voided_at IS NULL AND f.id = file AND d.access_level = 'PUBLIC' AND d.removed_at IS NULL AND f.scan_status = 'CLEAN' AND f.removed_at IS NULL
     LIMIT 1
$$;

-- ---------------------------------------------------------------------------------------------
-- The new kind of record belongs to the protected history.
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
        UNION ALL SELECT 'drone_custody', id FROM drone_custody WHERE drone_id = asset
        UNION ALL SELECT 'lifecycle_event', id FROM lifecycle_event WHERE drone_id = asset
        UNION ALL SELECT 'maintenance_event', lifecycle_event_id FROM maintenance_event WHERE drone_id = asset
        UNION ALL SELECT 'replacement_event', lifecycle_event_id FROM replacement_event WHERE drone_id = asset
        UNION ALL SELECT 'removal_event', lifecycle_event_id FROM removal_event WHERE drone_id = asset) r
     WHERE NOT EXISTS (SELECT 1 FROM history_seal s WHERE s.record_id = r.id AND s.table_name = r.source AND s.asset_id = asset)
$$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION label_ends_once(), public_document(char, uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public_document(char, uuid) TO aeris_app;
END $$;
