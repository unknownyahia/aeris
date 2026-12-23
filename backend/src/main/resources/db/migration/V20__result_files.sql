-- A result file with many tests: looked at first, then added, and taken back as a whole when it was the wrong one.

-- What a person said about the file, so it is read in the same way again. Nothing here says what stands in the rows: a preview
-- is worked out anew each time.
ALTER TABLE import_batch
    ALTER COLUMN source_id DROP NOT NULL, -- a list of batteries has no tests, so it needs no tester
    ALTER COLUMN status SET DEFAULT 'PREVIEW',
    DROP CONSTRAINT import_batch_status_check,
    ADD CONSTRAINT import_batch_status_check CHECK (status IN ('PREVIEW', 'DONE', 'TAKEN_BACK')),
    ADD COLUMN protocol_code varchar(64),
    ADD COLUMN protocol_version varchar(32),
    ADD COLUMN time_zone varchar(64),
    ADD COLUMN decimal_sign varchar(8) CHECK (decimal_sign IN ('DOT', 'COMMA')),
    ADD COLUMN date_order varchar(16) CHECK (date_order IN ('DAY_FIRST', 'MONTH_FIRST')),
    ADD COLUMN capacity_uncertainty_ah numeric(19, 8) CHECK (capacity_uncertainty_ah > 0),
    ADD COLUMN finished_by uuid REFERENCES person (id),
    ADD COLUMN taken_back_at timestamptz,
    ADD COLUMN taken_back_by uuid REFERENCES person (id),
    ADD COLUMN taken_back_reason text CHECK (char_length(btrim(taken_back_reason)) >= 3),
    ADD CONSTRAINT import_batch_protocol_fkey FOREIGN KEY (protocol_code, protocol_version) REFERENCES test_protocol (code, version),
    ADD CONSTRAINT import_batch_protocol_whole CHECK ((protocol_code IS NULL) = (protocol_version IS NULL)),
    ADD CONSTRAINT import_batch_from_somewhere CHECK (status = 'PREVIEW' OR source_id IS NOT NULL),
    ADD CONSTRAINT import_batch_finished CHECK (num_nonnulls(finished_at, finished_by) = CASE status WHEN 'PREVIEW' THEN 0 ELSE 2 END),
    ADD CONSTRAINT import_batch_taken_back CHECK (num_nonnulls(taken_back_at, taken_back_by, taken_back_reason) = CASE status WHEN 'TAKEN_BACK' THEN 3 ELSE 0 END);
CREATE INDEX ix_import_batch_newest ON import_batch (organisation_id, started_at DESC, id DESC);

-- A file goes one way: looked at, added, and perhaps taken back. What was said about it before stays as it was.
CREATE FUNCTION import_goes_one_way() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE may_change text[] := CASE OLD.status WHEN 'PREVIEW' THEN ARRAY['status', 'rows_read', 'rows_added', 'rows_already_known', 'rows_refused', 'finished_at', 'finished_by']
                                             WHEN 'DONE' THEN ARRAY['status', 'taken_back_at', 'taken_back_by', 'taken_back_reason'] ELSE '{}' END;
BEGIN
    IF to_jsonb(NEW) - may_change IS DISTINCT FROM to_jsonb(OLD) - may_change OR (OLD.status = 'PREVIEW' AND NEW.status = 'TAKEN_BACK') OR (OLD.status = 'DONE' AND NEW.status = 'PREVIEW') THEN
        RAISE EXCEPTION 'A file that was added stays as it was' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER import_goes_one_way BEFORE UPDATE ON import_batch FOR EACH ROW EXECUTE FUNCTION import_goes_one_way();

-- ---------------------------------------------------------------------------------------------
-- A file says something about many batteries. So whoever is limited to some fleets sees only the own files.
DROP POLICY mine ON import_batch;
CREATE POLICY see ON import_batch FOR SELECT USING (organisation_id = (SELECT app_organisation()) AND (started_by = (SELECT app_person()) OR (SELECT NOT EXISTS (SELECT 1 FROM my_fleet_limit()))));
CREATE POLICY add ON import_batch FOR INSERT WITH CHECK (organisation_id = app_organisation() AND started_by = app_person() AND is_our_file(file_id));
CREATE POLICY change ON import_batch FOR UPDATE USING (organisation_id = app_organisation() AND (started_by = app_person() OR NOT EXISTS (SELECT 1 FROM my_fleet_limit())))
    WITH CHECK (organisation_id = app_organisation() AND app_person() IN (finished_by, taken_back_by));
-- Which row of which file a test came from is the business of the organisation that loaded it.
DROP POLICY see ON evidence_import;
CREATE POLICY see ON evidence_import FOR SELECT USING (EXISTS (SELECT 1 FROM import_batch b WHERE b.id = import_batch_id));

DROP POLICY see ON stored_file;
CREATE POLICY see ON stored_file FOR SELECT USING ((organisation_id = app_organisation() AND uploaded_by = app_person())
    OR EXISTS (SELECT 1 FROM evidence_file x WHERE x.file_id = stored_file.id)
    OR EXISTS (SELECT 1 FROM model_document d WHERE d.file_id = stored_file.id AND d.removed_at IS NULL)
    OR EXISTS (SELECT 1 FROM import_batch b WHERE b.file_id = stored_file.id));

-- Tests that went because their whole file was wrong. That is one slip and not a hundred, and the right file may bring the
-- same tests once more. A test that somebody took back alone is none of these: a person has judged it.
CREATE FUNCTION tests_gone_with_a_file() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT x.evidence_id FROM import_batch b JOIN evidence_import x ON x.import_batch_id = b.id JOIN evidence_withdrawal w ON w.evidence_id = x.evidence_id
     WHERE b.organisation_id = (SELECT app_organisation()) AND b.status = 'TAKEN_BACK' AND w.withdrawn_at >= b.taken_back_at
$$;

-- ---------------------------------------------------------------------------------------------
-- What nobody needs any more goes at night. New here: previews that nobody confirmed.
CREATE OR REPLACE FUNCTION remove_expired(at_most integer) RETURNS TABLE (what text, removed integer) LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    what := 'answers'; -- kept for two days, so a request that comes twice gets the same answer
    DELETE FROM answered_request a WHERE a.ctid IN (SELECT ctid FROM answered_request WHERE created_at < now() - interval '2 days' LIMIT at_most);
    GET DIAGNOSTICS removed = ROW_COUNT; RETURN NEXT;
    what := 'invitations'; -- the e-mail address of somebody who never came
    DELETE FROM invitation i WHERE i.accepted_at IS NULL AND i.expires_at < now() - interval '30 days';
    GET DIAGNOSTICS removed = ROW_COUNT; RETURN NEXT;
    what := 'previews'; -- of files that nobody added; the file itself goes later, like every file that belongs to nothing
    DELETE FROM import_batch b WHERE b.status = 'PREVIEW' AND b.started_at < now() - interval '7 days';
    GET DIAGNOSTICS removed = ROW_COUNT; RETURN NEXT;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION import_goes_one_way(), tests_gone_with_a_file() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION tests_gone_with_a_file() TO aeris_app;
END $$;
