-- Why a person decided, why not something else, how it turned out, and what needs a person.

-- ---------------------------------------------------------------------------------------------
-- Everything around a decision

-- What else was possible and why not that, and what was known on that day. The id is the one of the decision. Decisions
-- of before have no such row, because nobody was asked.
CREATE TABLE decision_basis (
    id uuid PRIMARY KEY REFERENCES decision (id),
    component_instance_id uuid NOT NULL REFERENCES component_instance (id),
    -- [{"route": "REPAIR", "whyNot": "Two shops refused"}]. An empty list: the person said that nothing else was possible.
    others jsonb NOT NULL CHECK (jsonb_typeof(others) = 'array'),
    -- The part as it was called, its health, and what supported that result and what spoke against it.
    known jsonb NOT NULL CHECK (jsonb_typeof(known) = 'object')
);
-- A colleague sees it differently. That changes nothing, and it stays next to the decision.
CREATE TABLE decision_opinion (
    id uuid PRIMARY KEY,
    decision_id uuid NOT NULL REFERENCES decision (id),
    component_instance_id uuid NOT NULL REFERENCES component_instance (id),
    -- What this person would have chosen, if anything else.
    route varchar(16) CHECK (route IN ('KEEP', 'TEST_AGAIN', 'REUSE', 'REPAIR', 'REFURBISH', 'HARVEST', 'RECYCLE')),
    opinion text NOT NULL CHECK (char_length(btrim(opinion)) >= 3),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    written_by uuid NOT NULL REFERENCES person (id),
    written_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ix_decision_opinion ON decision_opinion (decision_id, written_at);
CREATE INDEX ix_decision_outcome ON decision_outcome (decision_id, recorded_at);
CREATE INDEX ix_decision_organisation ON decision (organisation_id, decided_at DESC);
CREATE TRIGGER decision_basis_keeps_history BEFORE UPDATE OR DELETE ON decision_basis FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
CREATE TRIGGER decision_opinion_keeps_history BEFORE UPDATE OR DELETE ON decision_opinion FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
CREATE TRIGGER seal AFTER INSERT ON decision_basis FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');
CREATE TRIGGER seal AFTER INSERT ON decision_opinion FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');

-- Decisions and reasons are for the owner of the battery and for whoever decided (ACCESS.md). Until now a repair shop with a
-- permission could read them too, and a buyer could read how the seller judged the deal afterwards.
CREATE FUNCTION parts_i_own() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ SELECT c.component_instance_id FROM part_custody c WHERE c.owner_organisation_id = (SELECT app_organisation()) AND c.valid_to IS NULL $$;
DROP POLICY see ON decision;
CREATE POLICY see ON decision FOR SELECT USING (component_instance_id NOT IN (SELECT hidden_parts()) AND (organisation_id = (SELECT app_organisation()) OR component_instance_id IN (SELECT parts_i_own())));
DROP POLICY see ON decision_outcome;
CREATE POLICY see ON decision_outcome FOR SELECT USING (EXISTS (SELECT 1 FROM decision d WHERE d.id = decision_id AND d.organisation_id = app_organisation()));
ALTER TABLE decision_basis ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON decision_basis FOR SELECT USING (EXISTS (SELECT 1 FROM decision d WHERE d.id = decision_basis.id AND d.organisation_id = app_organisation()));
CREATE POLICY add ON decision_basis FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM decision d WHERE d.id = decision_basis.id AND d.component_instance_id = decision_basis.component_instance_id
    AND d.organisation_id = app_organisation() AND d.decided_by = app_person()));
ALTER TABLE decision_opinion ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON decision_opinion FOR SELECT USING (organisation_id = app_organisation() AND EXISTS (SELECT 1 FROM decision d WHERE d.id = decision_id));
CREATE POLICY add ON decision_opinion FOR INSERT WITH CHECK (organisation_id = app_organisation() AND written_by = app_person()
    AND EXISTS (SELECT 1 FROM decision d WHERE d.id = decision_id AND d.component_instance_id = decision_opinion.component_instance_id AND d.organisation_id = app_organisation()));

-- ---------------------------------------------------------------------------------------------
-- The same slip again and again: what was the cause, and what was changed?

CREATE TABLE lesson (
    id uuid PRIMARY KEY,
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    -- The device and the person whose tests were corrected. One of them is empty when the slip happened with several.
    source_id uuid REFERENCES evidence_source (id),
    person_id uuid REFERENCES person (id),
    -- The reason that stood next to the corrections, as somebody wrote it.
    slip text NOT NULL CHECK (btrim(slip) <> ''),
    -- The first correction that counts for it.
    since timestamptz NOT NULL,
    -- It came back, although somebody had changed something.
    earlier_lesson_id uuid UNIQUE REFERENCES lesson (id),
    opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    cause text CHECK (char_length(btrim(cause)) >= 3),
    change text CHECK (char_length(btrim(change)) >= 3),
    answered_by uuid REFERENCES person (id),
    answered_at timestamptz,
    CHECK (num_nonnulls(source_id, person_id) > 0),
    CHECK (num_nonnulls(cause, change, answered_by, answered_at) IN (0, 4))
);
CREATE UNIQUE INDEX uq_lesson_open ON lesson (organisation_id, source_id, person_id, lower(slip)) NULLS NOT DISTINCT WHERE answered_at IS NULL;
-- An answer is given once. Whoever learns something better writes it at the next lesson.
CREATE FUNCTION keep_lesson() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
    IF TG_OP = 'DELETE' OR OLD.answered_at IS NOT NULL
       OR (to_jsonb(NEW) - ARRAY['cause', 'change', 'answered_by', 'answered_at']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['cause', 'change', 'answered_by', 'answered_at']) THEN
        RAISE EXCEPTION 'A lesson is only answered, and never changed' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER keep_lesson BEFORE UPDATE OR DELETE ON lesson FOR EACH ROW EXECUTE FUNCTION keep_lesson();
ALTER TABLE lesson ENABLE ROW LEVEL SECURITY;
CREATE POLICY mine ON lesson USING (organisation_id = app_organisation()) WITH CHECK (organisation_id = app_organisation() AND (answered_by IS NULL OR answered_by = app_person()));

-- ---------------------------------------------------------------------------------------------
-- What needs a person

-- `about` is the reason of a to-do: the test, the decision or the file. When a person has put a to-do aside, it does not
-- come back for the same reason, only for a new one.
ALTER TABLE work_item ADD COLUMN lesson_id uuid REFERENCES lesson (id), ADD COLUMN about uuid;
ALTER TABLE work_item DROP CONSTRAINT work_item_kind_check, DROP CONSTRAINT work_item_check;
ALTER TABLE work_item ADD CONSTRAINT work_item_kind_check CHECK (kind IN ('TEST_DUE', 'DECISION_NEEDED', 'IDENTITY_DISPUTED', 'OUTCOME_MISSING', 'FILE_BLOCKED', 'SAME_SLIP')),
    ADD CONSTRAINT work_item_is_about_one_thing CHECK (num_nonnulls(component_instance_id, drone_id, lesson_id) = 1 AND (kind = 'SAME_SLIP') = (lesson_id IS NOT NULL));
CREATE UNIQUE INDEX uq_work_item_lesson ON work_item (lesson_id) WHERE status = 'OPEN';
CREATE INDEX ix_work_item_put_aside ON work_item (organisation_id, kind, component_instance_id) WHERE status = 'DISMISSED';
-- A technician who is limited to some fleets has nothing to do with a battery in a drone of another fleet.
DROP POLICY mine ON work_item;
CREATE POLICY mine ON work_item USING (organisation_id = (SELECT app_organisation()) AND (component_instance_id IS NULL OR component_instance_id NOT IN (SELECT hidden_parts())))
    WITH CHECK (organisation_id = app_organisation());

-- ---------------------------------------------------------------------------------------------
-- The two new kinds of records belong to the protected history.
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
    REVOKE EXECUTE ON FUNCTION parts_i_own(), keep_lesson() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION parts_i_own() TO aeris_app;
    GRANT SELECT, INSERT ON decision_basis, decision_opinion TO aeris_app;
    GRANT SELECT, INSERT, UPDATE (cause, change, answered_by, answered_at) ON lesson TO aeris_app;
END $$;
