-- Reports and photos, imports, what people decided, and what to do next.

CREATE TABLE stored_file (
    id uuid PRIMARY KEY,
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    sha256 char(64) NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 26214400),
    media_type varchar(64) NOT NULL CHECK (media_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/csv', 'application/json')),
    original_name varchar(255) NOT NULL,
    storage_key uuid NOT NULL UNIQUE,
    uploaded_by uuid NOT NULL REFERENCES person (id),
    uploaded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    scan_status varchar(16) NOT NULL DEFAULT 'WAITING' CHECK (scan_status IN ('WAITING', 'CLEAN', 'BLOCKED')),
    keep_until date NOT NULL,
    removed_at timestamptz,
    removed_reason text,
    CHECK ((removed_at IS NULL) = (removed_reason IS NULL))
);
CREATE TABLE evidence_file (
    evidence_id uuid NOT NULL REFERENCES evidence (id),
    file_id uuid NOT NULL REFERENCES stored_file (id),
    role varchar(16) NOT NULL CHECK (role IN ('TEST_REPORT', 'PHOTO', 'LOG', 'OTHER')),
    PRIMARY KEY (evidence_id, file_id)
);

-- Documents about a battery model: manuals, declarations, test reports. The level says who may open one.
CREATE TABLE model_document (
    component_type_id uuid NOT NULL REFERENCES component_type (id),
    file_id uuid NOT NULL REFERENCES stored_file (id),
    kind varchar(32) NOT NULL CHECK (kind IN ('DECLARATION_OF_CONFORMITY', 'DISMANTLING', 'SAFETY', 'SPARE_PARTS', 'DUE_DILIGENCE', 'TEST_REPORT', 'WASTE_INFORMATION', 'OTHER')),
    access_level varchar(24) NOT NULL CHECK (access_level IN ('PUBLIC', 'LEGITIMATE_INTEREST', 'AUTHORITY')),
    added_by uuid NOT NULL REFERENCES person (id),
    added_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (component_type_id, file_id),
    -- Annex XIII, point 3: test reports are for authorities only.
    CHECK (kind <> 'TEST_REPORT' OR access_level = 'AUTHORITY')
);

-- One uploaded result file or flight log. Rows that cannot be read are listed, never dropped in silence.
CREATE TABLE import_batch (
    id uuid PRIMARY KEY,
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    source_id uuid NOT NULL,
    file_id uuid NOT NULL REFERENCES stored_file (id),
    adapter varchar(64) NOT NULL,
    adapter_version varchar(32) NOT NULL,
    status varchar(16) NOT NULL DEFAULT 'WAITING' CHECK (status IN ('WAITING', 'PREVIEW', 'DONE', 'FAILED')),
    rows_read integer NOT NULL DEFAULT 0 CHECK (rows_read >= 0),
    rows_added integer NOT NULL DEFAULT 0 CHECK (rows_added >= 0),
    rows_already_known integer NOT NULL DEFAULT 0 CHECK (rows_already_known >= 0),
    rows_refused integer NOT NULL DEFAULT 0 CHECK (rows_refused >= 0),
    started_by uuid NOT NULL REFERENCES person (id),
    started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    finished_at timestamptz,
    FOREIGN KEY (source_id, organisation_id) REFERENCES evidence_source (id, organisation_id),
    CHECK (status <> 'DONE' OR rows_read = rows_added + rows_already_known + rows_refused)
);
CREATE TABLE import_refusal (
    import_batch_id uuid NOT NULL REFERENCES import_batch (id),
    row_number integer NOT NULL CHECK (row_number > 0),
    code varchar(48) NOT NULL,
    detail text NOT NULL,
    PRIMARY KEY (import_batch_id, row_number)
);
CREATE TABLE evidence_import (
    evidence_id uuid PRIMARY KEY REFERENCES evidence (id),
    import_batch_id uuid NOT NULL REFERENCES import_batch (id),
    row_number integer NOT NULL CHECK (row_number > 0),
    UNIQUE (import_batch_id, row_number)
);

CREATE TABLE decision (
    id uuid PRIMARY KEY,
    component_instance_id uuid NOT NULL REFERENCES component_instance (id),
    route varchar(16) NOT NULL CHECK (route IN ('KEEP', 'TEST_AGAIN', 'REUSE', 'REPAIR', 'REFURBISH', 'HARVEST', 'RECYCLE')),
    reason text NOT NULL CHECK (btrim(reason) <> ''),
    -- What AERIS suggested at that moment, if anything, so both can be compared later.
    suggested_route varchar(16) CHECK (suggested_route IN ('KEEP', 'TEST_AGAIN', 'REUSE', 'REPAIR', 'REFURBISH', 'HARVEST', 'RECYCLE')),
    assessment_id uuid REFERENCES part_assessment (id),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    decided_by uuid NOT NULL REFERENCES person (id),
    decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    replaces_decision_id uuid UNIQUE REFERENCES decision (id)
);
CREATE INDEX ix_decision_part ON decision (component_instance_id, decided_at DESC);
CREATE TABLE decision_outcome (
    id uuid PRIMARY KEY,
    decision_id uuid NOT NULL REFERENCES decision (id),
    outcome varchar(24) NOT NULL CHECK (outcome IN ('AS_EXPECTED', 'BETTER', 'WORSE', 'FAILED_IN_USE', 'NOT_CARRIED_OUT')),
    note text,
    money_saved numeric(14, 2),
    currency char(3) CHECK (currency ~ '^[A-Z]{3}$'),
    recorded_by uuid NOT NULL REFERENCES person (id),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    CHECK ((money_saved IS NULL) = (currency IS NULL))
);

CREATE TABLE work_item (
    id uuid PRIMARY KEY,
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    component_instance_id uuid REFERENCES component_instance (id),
    drone_id uuid REFERENCES drone (id),
    kind varchar(24) NOT NULL CHECK (kind IN ('TEST_DUE', 'DECISION_NEEDED', 'IDENTITY_DISPUTED', 'OUTCOME_MISSING', 'FILE_BLOCKED')),
    due_on date,
    assigned_to uuid REFERENCES person (id),
    status varchar(16) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'DONE', 'DISMISSED')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    closed_at timestamptz,
    closed_by uuid REFERENCES person (id),
    closed_note text,
    CHECK (num_nonnulls(component_instance_id, drone_id) = 1),
    CHECK ((status = 'OPEN') = (closed_at IS NULL)),
    CHECK (status <> 'DISMISSED' OR closed_note IS NOT NULL)
);
-- The same reminder never appears twice.
CREATE UNIQUE INDEX uq_work_item_open ON work_item (organisation_id, kind, coalesce(component_instance_id, drone_id)) WHERE status = 'OPEN';

CREATE TRIGGER decision_keeps_history BEFORE UPDATE OR DELETE ON decision FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
CREATE TRIGGER decision_outcome_keeps_history BEFORE UPDATE OR DELETE ON decision_outcome FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
CREATE TRIGGER evidence_import_keeps_history BEFORE UPDATE OR DELETE ON evidence_import FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
CREATE TRIGGER evidence_file_keeps_history BEFORE UPDATE OR DELETE ON evidence_file FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
CREATE TRIGGER seal AFTER INSERT ON decision FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');

ALTER TABLE stored_file ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON stored_file FOR SELECT USING (organisation_id = app_organisation() OR id IN (SELECT file_id FROM evidence_file));
CREATE POLICY add ON stored_file FOR INSERT WITH CHECK (organisation_id = app_organisation() AND uploaded_by = app_person());
CREATE POLICY change ON stored_file FOR UPDATE USING (organisation_id = app_organisation());
ALTER TABLE evidence_file ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON evidence_file FOR SELECT USING (EXISTS (SELECT 1 FROM evidence e WHERE e.id = evidence_id));
CREATE POLICY add ON evidence_file FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM evidence e WHERE e.id = evidence_id AND e.organisation_id = app_organisation())
    AND EXISTS (SELECT 1 FROM stored_file f WHERE f.id = file_id AND f.organisation_id = app_organisation()));
ALTER TABLE model_document ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON model_document FOR SELECT USING (access_level = 'PUBLIC' OR EXISTS (SELECT 1 FROM stored_file f WHERE f.id = file_id AND f.organisation_id = app_organisation()));
CREATE POLICY add ON model_document FOR INSERT WITH CHECK (added_by = app_person() AND EXISTS (SELECT 1 FROM stored_file f WHERE f.id = file_id AND f.organisation_id = app_organisation()));
ALTER TABLE import_batch ENABLE ROW LEVEL SECURITY;
CREATE POLICY mine ON import_batch USING (organisation_id = app_organisation());
ALTER TABLE import_refusal ENABLE ROW LEVEL SECURITY;
CREATE POLICY mine ON import_refusal USING (EXISTS (SELECT 1 FROM import_batch b WHERE b.id = import_batch_id));
ALTER TABLE evidence_import ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON evidence_import FOR SELECT USING (EXISTS (SELECT 1 FROM evidence e WHERE e.id = evidence_id));
CREATE POLICY add ON evidence_import FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM import_batch b WHERE b.id = import_batch_id));
ALTER TABLE decision ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON decision FOR SELECT USING (component_instance_id IN (SELECT my_parts()) OR organisation_id = app_organisation());
CREATE POLICY add ON decision FOR INSERT WITH CHECK (organisation_id = app_organisation() AND decided_by = app_person()
    AND component_instance_id IN (SELECT component_instance_id FROM part_custody WHERE owner_organisation_id = app_organisation() AND valid_to IS NULL));
ALTER TABLE decision_outcome ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON decision_outcome FOR SELECT USING (EXISTS (SELECT 1 FROM decision d WHERE d.id = decision_id));
CREATE POLICY add ON decision_outcome FOR INSERT WITH CHECK (recorded_by = app_person() AND EXISTS (SELECT 1 FROM decision d WHERE d.id = decision_id AND d.organisation_id = app_organisation()));
ALTER TABLE work_item ENABLE ROW LEVEL SECURITY;
CREATE POLICY mine ON work_item USING (organisation_id = app_organisation());

-- For the nightly clean-up: files that belong to nothing after some days. The row stays, only the content goes.
CREATE FUNCTION files_to_remove(older_than interval, at_most integer) RETURNS TABLE (id uuid, storage_key uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT f.id, f.storage_key FROM stored_file f
     WHERE f.removed_at IS NULL AND f.uploaded_at < now() - older_than
       AND NOT EXISTS (SELECT 1 FROM evidence_file e WHERE e.file_id = f.id)
       AND NOT EXISTS (SELECT 1 FROM model_document d WHERE d.file_id = f.id)
       AND NOT EXISTS (SELECT 1 FROM import_batch b WHERE b.file_id = f.id)
     ORDER BY f.uploaded_at LIMIT at_most
$$;
CREATE FUNCTION file_was_removed(file uuid, why text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ UPDATE stored_file SET removed_at = clock_timestamp(), removed_reason = why WHERE id = file AND removed_at IS NULL $$;
