-- Photos and reports next to the number, and documents next to a battery model.

CREATE INDEX ix_evidence_file_file ON evidence_file (file_id);
CREATE INDEX ix_model_document_file ON model_document (file_id);
CREATE INDEX ix_stored_file_same ON stored_file (organisation_id, sha256);
CREATE INDEX ix_stored_file_waiting ON stored_file (uploaded_at) WHERE scan_status = 'WAITING' AND removed_at IS NULL;

-- A wrong document is gone at once for everybody who could open it. The row stays and says who took it away.
ALTER TABLE model_document ADD COLUMN removed_at timestamptz, ADD COLUMN removed_by uuid REFERENCES person (id),
    ADD CONSTRAINT model_document_removed CHECK ((removed_at IS NULL) = (removed_by IS NULL));

-- ---------------------------------------------------------------------------------------------
-- A technician who is limited to some fleets sees nothing about a battery in a drone of another fleet (ACCESS.md). What
-- the own organisation had written about it was visible all the same, for whoever knew its id.
CREATE FUNCTION hidden_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT i.component_instance_id FROM component_installation i JOIN drone_custody c ON c.drone_id = i.drone_id AND c.valid_to IS NULL
     WHERE i.valid_to IS NULL AND c.owner_organisation_id = app_organisation() AND EXISTS (SELECT 1 FROM my_fleet_limit()) AND i.drone_id NOT IN (SELECT my_drones())
$$;
DROP POLICY see ON evidence;
CREATE POLICY see ON evidence FOR SELECT USING (component_instance_id NOT IN (SELECT hidden_parts()) AND (organisation_id = app_organisation() OR component_instance_id IN (SELECT my_parts())
    OR (component_instance_id IN (SELECT former_parts()) AND was_my_part(component_instance_id, observed_at))));
DROP POLICY see ON part_assessment;
CREATE POLICY see ON part_assessment FOR SELECT USING (component_instance_id NOT IN (SELECT hidden_parts()) AND (organisation_id = app_organisation() OR component_instance_id IN (SELECT my_parts())
    OR (component_instance_id IN (SELECT former_parts()) AND was_my_part(component_instance_id, assessed_at))));
DROP POLICY see ON decision;
CREATE POLICY see ON decision FOR SELECT USING (component_instance_id NOT IN (SELECT hidden_parts()) AND (organisation_id = app_organisation() OR component_instance_id IN (SELECT my_parts())));

-- Who may know about a file: whoever uploaded it, and whoever sees the test or the model it belongs to. Until now
-- everybody in the organisation did, also a technician who does not see that battery.
DROP POLICY see ON stored_file;
CREATE POLICY see ON stored_file FOR SELECT USING ((organisation_id = app_organisation() AND uploaded_by = app_person())
    OR EXISTS (SELECT 1 FROM evidence_file x WHERE x.file_id = stored_file.id)
    OR EXISTS (SELECT 1 FROM model_document d WHERE d.file_id = stored_file.id AND d.removed_at IS NULL));
-- The rules of a file and of what it belongs to would ask each other in a circle, so this question goes past them.
CREATE FUNCTION is_our_file(file uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ SELECT EXISTS (SELECT 1 FROM stored_file f WHERE f.id = file AND f.organisation_id = app_organisation()) $$;
DROP POLICY add ON evidence_file;
CREATE POLICY add ON evidence_file FOR INSERT WITH CHECK (is_our_file(file_id) AND EXISTS (SELECT 1 FROM evidence e WHERE e.id = evidence_id AND e.organisation_id = app_organisation()));
-- Documents of a model: everybody who sees the model, but reports for authorities only the organisation that entered it.
DROP POLICY see ON model_document;
CREATE POLICY see ON model_document FOR SELECT USING (EXISTS (SELECT 1 FROM component_type t WHERE t.id = component_type_id AND (model_document.access_level <> 'AUTHORITY' OR t.organisation_id = app_organisation())));
DROP POLICY add ON model_document;
CREATE POLICY add ON model_document FOR INSERT WITH CHECK (added_by = app_person() AND is_our_file(file_id) AND my_role() IN ('OWNER', 'FLEET_MANAGER', 'ASSESSOR')
    AND EXISTS (SELECT 1 FROM component_type t WHERE t.id = component_type_id AND t.organisation_id = app_organisation()));
CREATE POLICY change ON model_document FOR UPDATE USING (my_role() IN ('OWNER', 'FLEET_MANAGER', 'ASSESSOR')
    AND EXISTS (SELECT 1 FROM component_type t WHERE t.id = component_type_id AND t.organisation_id = app_organisation()));
-- What is known about a file never changes, and only the check of viruses says that a waiting one is clean.
DROP POLICY change ON stored_file;

-- ---------------------------------------------------------------------------------------------
-- A file that is gone cannot be used. The lock waits for a clean-up that takes the file away at this very moment.
CREATE FUNCTION keep_file() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE gone timestamptz;
BEGIN
    SELECT f.removed_at INTO gone FROM stored_file f WHERE f.id = NEW.file_id FOR SHARE;
    IF gone IS NOT NULL THEN RAISE EXCEPTION 'This file is not there any more' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER keep_file BEFORE INSERT ON evidence_file FOR EACH ROW EXECUTE FUNCTION keep_file();
CREATE TRIGGER keep_file BEFORE INSERT ON import_batch FOR EACH ROW EXECUTE FUNCTION keep_file();
CREATE TRIGGER keep_file BEFORE INSERT OR UPDATE ON model_document FOR EACH ROW WHEN (NEW.removed_at IS NULL) EXECUTE FUNCTION keep_file();

CREATE FUNCTION is_file_in_use(file uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM evidence_file x WHERE x.file_id = file) OR EXISTS (SELECT 1 FROM import_batch b WHERE b.file_id = file)
        OR EXISTS (SELECT 1 FROM model_document d WHERE d.file_id = file AND d.removed_at IS NULL)
$$;
CREATE OR REPLACE FUNCTION files_to_remove(older_than interval, at_most integer) RETURNS TABLE (id uuid, storage_key uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT f.id, f.storage_key FROM stored_file f
     WHERE f.removed_at IS NULL AND f.uploaded_at < now() - older_than AND NOT is_file_in_use(f.id) ORDER BY f.uploaded_at LIMIT at_most
$$;
-- Asks once more, because somebody may have used the file since the list was made.
CREATE OR REPLACE FUNCTION file_was_removed(file uuid, why text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    PERFORM 1 FROM stored_file f WHERE f.id = file FOR UPDATE;
    IF is_file_in_use(file) THEN RAISE EXCEPTION 'This file belongs to something' USING ERRCODE = 'restrict_violation'; END IF;
    UPDATE stored_file SET removed_at = clock_timestamp(), removed_reason = why WHERE id = file AND removed_at IS NULL;
END $$;

-- ---------------------------------------------------------------------------------------------
-- Files that came while the virus scanner was away.
CREATE FUNCTION files_waiting(at_most integer) RETURNS TABLE (id uuid, storage_key uuid, since timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT f.id, f.storage_key, f.uploaded_at FROM stored_file f WHERE f.scan_status = 'WAITING' AND f.removed_at IS NULL ORDER BY f.uploaded_at LIMIT at_most
$$;
-- A blocked file is never kept. When it belongs to a battery already, somebody has to bring a good one.
CREATE FUNCTION file_was_checked(file uuid, clean boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    UPDATE stored_file SET scan_status = CASE WHEN clean THEN 'CLEAN' ELSE 'BLOCKED' END, removed_at = CASE WHEN NOT clean THEN clock_timestamp() END,
           removed_reason = CASE WHEN NOT clean THEN 'The virus check stopped it' END
     WHERE id = file AND scan_status = 'WAITING' AND removed_at IS NULL;
    IF NOT FOUND OR clean THEN RETURN; END IF;
    INSERT INTO work_item (id, organisation_id, component_instance_id, kind, assigned_to)
    SELECT gen_random_uuid(), f.organisation_id, e.component_instance_id, 'FILE_BLOCKED',
           (SELECT m.person_id FROM membership m WHERE m.person_id = f.uploaded_by AND m.organisation_id = f.organisation_id AND m.ended_at IS NULL)
      FROM stored_file f JOIN evidence_file x ON x.file_id = f.id JOIN evidence e ON e.id = x.evidence_id WHERE f.id = file
    ON CONFLICT (organisation_id, kind, (coalesce(component_instance_id, drone_id))) WHERE status = 'OPEN' DO NOTHING;
END $$;

-- The fingerprint of a file is part of the sealed test. Every night one part of the files is read and compared with it.
CREATE FUNCTION files_slice(n integer, groups integer) RETURNS TABLE (id uuid, storage_key uuid, sha256 text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT f.id, f.storage_key, f.sha256::text FROM stored_file f WHERE f.removed_at IS NULL AND abs(hashtextextended(f.id::text, 0) % groups) = n AND is_file_in_use(f.id)
$$;
CREATE FUNCTION file_is_broken(file uuid, what text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    INSERT INTO history_alarm (asset_id, position, table_name, record_id, problem)
    SELECT s.asset_id, s.position, s.table_name, s.record_id, what FROM evidence_file x JOIN history_seal s ON s.record_id = x.evidence_id AND s.table_name = 'evidence' WHERE x.file_id = file
    ON CONFLICT DO NOTHING
$$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION hidden_parts(), is_our_file(uuid), keep_file(), is_file_in_use(uuid), files_waiting(integer), file_was_checked(uuid, boolean), files_slice(integer, integer), file_is_broken(uuid, text) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION hidden_parts(), is_our_file(uuid) TO aeris_app;
    GRANT EXECUTE ON FUNCTION files_waiting(integer), file_was_checked(uuid, boolean), files_slice(integer, integer), file_is_broken(uuid, text) TO aeris_retention;
    REVOKE UPDATE ON stored_file FROM aeris_app;
    GRANT UPDATE (kind, access_level, added_by, added_at, removed_at, removed_by) ON model_document TO aeris_app;
END $$;
