-- Putting a mistake right without hiding it.

-- A test that should never have been at this battery: typed at the wrong one, or loaded from the wrong file. It stays
-- readable, with the reason, and no longer counts. When it belongs to another battery, AERIS stores it there again.
CREATE TABLE evidence_withdrawal (
    id uuid PRIMARY KEY,
    evidence_id uuid NOT NULL UNIQUE REFERENCES evidence (id),
    component_instance_id uuid NOT NULL REFERENCES component_instance (id),
    reason text NOT NULL CHECK (char_length(btrim(reason)) >= 3),
    moved_to_evidence_id uuid UNIQUE REFERENCES evidence (id),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    withdrawn_by uuid NOT NULL REFERENCES person (id),
    withdrawn_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ix_evidence_withdrawal_part ON evidence_withdrawal (component_instance_id);
CREATE FUNCTION check_withdrawal() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE wrong evidence;
BEGIN
    SELECT * INTO wrong FROM evidence WHERE id = NEW.evidence_id;
    IF wrong.component_instance_id IS DISTINCT FROM NEW.component_instance_id OR wrong.organisation_id IS DISTINCT FROM NEW.organisation_id THEN
        RAISE EXCEPTION 'Only the organisation that wrote a test can take it back' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM evidence c WHERE c.corrects_evidence_id = NEW.evidence_id) THEN
        RAISE EXCEPTION 'This test was corrected before. Take the correction back instead' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER withdrawal_check BEFORE INSERT ON evidence_withdrawal FOR EACH ROW EXECUTE FUNCTION check_withdrawal();
CREATE TRIGGER evidence_withdrawal_keeps_history BEFORE UPDATE OR DELETE ON evidence_withdrawal FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
CREATE TRIGGER seal AFTER INSERT ON evidence_withdrawal FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');
ALTER TABLE evidence_withdrawal ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON evidence_withdrawal FOR SELECT USING (EXISTS (SELECT 1 FROM evidence e WHERE e.id = evidence_id));
CREATE POLICY add ON evidence_withdrawal FOR INSERT WITH CHECK (organisation_id = app_organisation() AND withdrawn_by = app_person() AND component_instance_id IN (SELECT my_testable_parts()));

-- What counts today: every record that nobody corrected and nobody took back.
CREATE OR REPLACE VIEW current_evidence WITH (security_invoker = true) AS
    SELECT e.* FROM evidence e WHERE NOT EXISTS (SELECT 1 FROM evidence c WHERE c.corrects_evidence_id = e.id)
       AND NOT EXISTS (SELECT 1 FROM evidence_withdrawal w WHERE w.evidence_id = e.id);

-- A test that was taken back is over. Whoever wants to say something about it adds a new one.
CREATE FUNCTION refuse_correction_of_withdrawn() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM evidence_withdrawal w WHERE w.evidence_id = NEW.corrects_evidence_id) THEN
        RAISE EXCEPTION 'This test was taken back before' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER no_correction_of_withdrawn BEFORE INSERT ON evidence FOR EACH ROW WHEN (NEW.corrects_evidence_id IS NOT NULL) EXECUTE FUNCTION refuse_correction_of_withdrawn();

-- Whoever decided because of a wrong test hears about it. The decision can belong to another organisation than the test:
-- a shop corrects its own test, and the owner has decided with it.
CREATE FUNCTION remind_of_a_wrong_test(wrong uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    INSERT INTO work_item (id, organisation_id, component_instance_id, kind, assigned_to)
    SELECT DISTINCT ON (d.organisation_id) gen_random_uuid(), d.organisation_id, d.component_instance_id, 'DECISION_NEEDED',
           (SELECT m.person_id FROM membership m WHERE m.person_id = d.decided_by AND m.organisation_id = d.organisation_id AND m.ended_at IS NULL)
      FROM decision d JOIN part_assessment_evidence x ON x.assessment_id = d.assessment_id
      JOIN part_custody c ON c.component_instance_id = d.component_instance_id AND c.valid_to IS NULL AND c.owner_organisation_id = d.organisation_id
      JOIN component_instance p ON p.id = d.component_instance_id AND p.retired_at IS NULL
     WHERE x.evidence_id = wrong AND NOT EXISTS (SELECT 1 FROM decision n WHERE n.replaces_decision_id = d.id)
     ORDER BY d.organisation_id, d.decided_at DESC
    ON CONFLICT (organisation_id, kind, (coalesce(component_instance_id, drone_id))) WHERE status = 'OPEN'
    DO UPDATE SET assigned_to = coalesce(work_item.assigned_to, excluded.assigned_to)
$$;
CREATE FUNCTION tell_who_decided() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    PERFORM remind_of_a_wrong_test(CASE TG_TABLE_NAME WHEN 'evidence' THEN (to_jsonb(NEW) ->> 'corrects_evidence_id')::uuid ELSE (to_jsonb(NEW) ->> 'evidence_id')::uuid END);
    RETURN NULL;
END $$;
CREATE TRIGGER tell_who_decided AFTER INSERT ON evidence FOR EACH ROW WHEN (NEW.corrects_evidence_id IS NOT NULL) EXECUTE FUNCTION tell_who_decided();
CREATE TRIGGER tell_who_decided AFTER INSERT ON evidence_withdrawal FOR EACH ROW EXECUTE FUNCTION tell_who_decided();

-- Somebody who switches the triggers off can also slip a new record in. It has no seal.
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
        UNION ALL SELECT 'electronics_change', id FROM electronics_change WHERE component_instance_id = asset
        UNION ALL SELECT 'battery_unit', component_instance_id FROM battery_unit WHERE component_instance_id = asset
        UNION ALL SELECT 'battery_unit_history', id FROM battery_unit_history WHERE component_instance_id = asset
        UNION ALL SELECT 'decision', id FROM decision WHERE component_instance_id = asset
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
    REVOKE EXECUTE ON FUNCTION check_withdrawal(), refuse_correction_of_withdrawn(), remind_of_a_wrong_test(uuid), tell_who_decided() FROM PUBLIC;
    GRANT SELECT, INSERT ON evidence_withdrawal TO aeris_app;
END $$;
