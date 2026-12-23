-- What the API needs on top of the tables for tests and results.

-- Grows with every change of a part, so two people never overwrite each other (If-Match).
ALTER TABLE component_instance ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version >= 1);

-- What AERIS noticed when the test came in. Such a test is kept, and the reader sees the remark.
ALTER TABLE evidence ADD COLUMN warnings text[] NOT NULL DEFAULT '{}'
    CHECK (warnings <@ ARRAY['CALIBRATION_ENDED', 'BETTER_THAN_BEFORE', 'ABOVE_RATED_CAPACITY', 'SAME_DAY_TEST', 'FASTER_THAN_POSSIBLE']);

ALTER TABLE test_protocol ADD CHECK (version ~ '^[0-9]+(\.[0-9]+)*$');

-- Each organisation decides which test protocol it trusts, and names the expert who checked it. So nobody can switch
-- on a method for somebody else.
CREATE TABLE protocol_activation (
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    protocol_code varchar(64) NOT NULL,
    protocol_version varchar(32) NOT NULL,
    reviewed_by varchar(160) NOT NULL CHECK (btrim(reviewed_by) <> ''),
    reviewed_on date NOT NULL,
    activated_by uuid NOT NULL REFERENCES person (id),
    activated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (organisation_id, protocol_code, protocol_version),
    FOREIGN KEY (protocol_code, protocol_version) REFERENCES test_protocol (code, version)
);
CREATE TRIGGER protocol_activation_keeps_history BEFORE UPDATE OR DELETE ON protocol_activation FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
ALTER TABLE protocol_activation ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON protocol_activation FOR SELECT USING (organisation_id = app_organisation());
CREATE POLICY add ON protocol_activation FOR INSERT WITH CHECK (organisation_id = app_organisation() AND activated_by = app_person() AND my_role() IN ('OWNER', 'FLEET_MANAGER', 'ASSESSOR'));

-- The photo and the report belong to the test: the seal covers their fingerprints, and nothing is added later.
CREATE OR REPLACE FUNCTION record_fingerprint(t text, id uuid) RETURNS char(64) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE body jsonb; files jsonb; key text := CASE WHEN t IN ('maintenance_event', 'replacement_event', 'removal_event') THEN 'lifecycle_event_id' ELSE 'id' END;
BEGIN
    EXECUTE format('SELECT to_jsonb(r) FROM %I r WHERE r.%I = $1', t, key) INTO body USING id;
    IF t = 'evidence' THEN
        body := body || jsonb_build_object('values', (SELECT coalesce(jsonb_object_agg(v.property_code, jsonb_build_array(v.value, v.uncertainty)), '{}') FROM evidence_value v WHERE v.evidence_id = record_fingerprint.id));
        SELECT jsonb_agg(f.sha256 ORDER BY f.sha256) INTO files FROM evidence_file x JOIN stored_file f ON f.id = x.file_id WHERE x.evidence_id = record_fingerprint.id;
        IF files IS NOT NULL THEN body := body || jsonb_build_object('files', files); END IF;
    ELSIF t = 'part_assessment' THEN
        body := body || jsonb_build_object('evidence', (SELECT coalesce(jsonb_agg(a.evidence_id ORDER BY a.evidence_id), '[]') FROM part_assessment_evidence a WHERE a.assessment_id = record_fingerprint.id));
    END IF;
    RETURN sha256_hex(body::text);
END $$;
CREATE TRIGGER only_before_seal BEFORE INSERT ON evidence_file FOR EACH ROW EXECUTE FUNCTION refuse_after_seal('evidence_id');

-- The name of whoever wrote a record travels with the part, also after a sale. The ids are random, so only somebody
-- who already sees such a record can ask.
CREATE FUNCTION organisation_name(o uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ SELECT name FROM organisation WHERE id = o $$;

-- Who owns a part and who has it in hand, for everybody who may see the part: also for a guest with a permission.
CREATE FUNCTION custody_of_part(p uuid) RETURNS TABLE (owner_organisation_id uuid, holder_organisation_id uuid, valid_from timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.owner_organisation_id, c.holder_organisation_id, c.valid_from FROM part_custody c
     WHERE c.component_instance_id = p AND c.valid_to IS NULL AND p IN (SELECT my_parts())
$$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    GRANT SELECT, INSERT ON protocol_activation TO aeris_app;
    REVOKE EXECUTE ON FUNCTION organisation_name(uuid), custody_of_part(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION organisation_name(uuid), custody_of_part(uuid) TO aeris_app;
END $$;
