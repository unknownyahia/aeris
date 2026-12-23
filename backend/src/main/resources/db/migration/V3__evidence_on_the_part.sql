-- A test belongs to the part, wherever the part is.

-- Where a value comes from: a tester, a person, a log file, a live link or the simulator.
CREATE TABLE evidence_source (
    id uuid PRIMARY KEY,
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    kind varchar(16) NOT NULL CHECK (kind IN ('BENCH_TESTER', 'PERSON', 'LOG_FILE', 'LIVE_LINK', 'SIMULATOR')),
    name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
    maker varchar(128),
    model varchar(128),
    serial_number varchar(128),
    calibration_reference varchar(256),
    calibrated_until date,
    -- The account a device or tester signs in with. It may only add evidence through this source.
    client_id varchar(255) UNIQUE,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (id, organisation_id)
);

-- Which organisation does this device speak for? Nothing comes back for an unknown or switched-off device.
CREATE FUNCTION sign_in_device(account text) RETURNS TABLE (source_id uuid, organisation_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ SELECT s.id, s.organisation_id FROM evidence_source s WHERE s.client_id = account AND s.active $$;

CREATE TABLE test_protocol (
    code varchar(64) NOT NULL,
    version varchar(32) NOT NULL,
    title varchar(200) NOT NULL,
    status varchar(16) NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'RETIRED')),
    body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object'),
    reviewed_by varchar(160),
    reviewed_on date,
    PRIMARY KEY (code, version),
    CHECK (status = 'DRAFT' OR (reviewed_by IS NOT NULL AND reviewed_on IS NOT NULL))
);

CREATE TABLE evidence_property (
    code varchar(64) PRIMARY KEY,
    name varchar(128) NOT NULL,
    unit varchar(16) NOT NULL,
    minimum numeric(19, 8) NOT NULL,
    maximum numeric(19, 8) NOT NULL,
    component_category varchar(64) NOT NULL,
    CHECK (minimum < maximum)
);
INSERT INTO evidence_property (code, name, unit, minimum, maximum, component_category) VALUES
    ('DISCHARGE_CAPACITY', 'Capacity delivered in a full discharge', 'Ah', 0, 1000, 'BATTERY'),
    ('DISCHARGE_ENERGY', 'Energy delivered in a full discharge', 'Wh', 0, 100000, 'BATTERY'),
    ('PACK_RESISTANCE', 'Internal resistance of the pack', 'mOhm', 0, 10000, 'BATTERY'),
    ('CELL_RESISTANCE_MAX', 'Highest internal resistance of a single cell', 'mOhm', 0, 1000, 'BATTERY'),
    ('CELL_VOLTAGE_SPREAD', 'Largest voltage difference between cells at rest', 'mV', 0, 5000, 'BATTERY'),
    ('DISCHARGE_CURRENT', 'Discharge current during the test', 'A', 0, 2000, 'BATTERY'),
    ('CUTOFF_VOLTAGE', 'Voltage at which the discharge stopped', 'V', 0, 1000, 'BATTERY'),
    ('TEMPERATURE_START', 'Pack temperature at the start', 'degC', -40, 90, 'BATTERY'),
    ('TEMPERATURE_MAX', 'Highest pack temperature during the test', 'degC', -40, 150, 'BATTERY'),
    ('CYCLE_COUNT', 'Charge cycles reported by the pack', 'cycles', 0, 100000, 'BATTERY'),
    ('AGE_DAYS', 'Age since production', 'days', 0, 20000, 'BATTERY'),
    ('STATE_OF_CHARGE', 'State of charge', '%', 0, 100, 'BATTERY'),
    ('SELF_DISCHARGE', 'Charge lost at rest per month', '%', 0, 100, 'BATTERY'),
    ('ROUND_TRIP_EFFICIENCY', 'Energy returned per energy charged', '%', 0, 100, 'BATTERY'),
    ('POWER_CAPABILITY', 'Highest power the pack can deliver', 'W', 0, 1000000, 'BATTERY'),
    ('ENERGY_THROUGHPUT', 'Energy delivered since first use', 'kWh', 0, 1000000, 'BATTERY'),
    ('CAPACITY_THROUGHPUT', 'Charge delivered since first use', 'Ah', 0, 100000000, 'BATTERY'),
    ('DEEP_DISCHARGE_COUNT', 'Deep discharges since first use', 'events', 0, 100000, 'BATTERY'),
    ('EXTREME_TEMPERATURE_TIME', 'Time outside the allowed temperature', 'h', 0, 200000, 'BATTERY'),
    ('EXTREME_TEMPERATURE_CHARGING', 'Charging time outside the allowed temperature', 'h', 0, 200000, 'BATTERY');

CREATE TABLE evidence (
    id uuid PRIMARY KEY,
    component_instance_id uuid NOT NULL REFERENCES component_instance (id),
    kind varchar(24) NOT NULL CHECK (kind IN ('CAPACITY_TEST', 'RESISTANCE_TEST', 'INSPECTION', 'FLIGHT_SUMMARY', 'MAKER_DATA')),
    basis varchar(16) NOT NULL CHECK (basis IN ('MEASURED', 'ESTIMATED', 'DECLARED', 'SIMULATED')),
    place varchar(16) NOT NULL CHECK (place IN ('IN_DRONE', 'ON_SHELF', 'ON_BENCH')),
    observed_at timestamptz NOT NULL,
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    -- The installation at the moment of the test, filled in by the database and never changed later.
    installation_id uuid REFERENCES component_installation (id),
    drone_id uuid REFERENCES drone (id),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    source_id uuid NOT NULL,
    protocol_code varchar(64),
    protocol_version varchar(32),
    note text,
    corrects_evidence_id uuid UNIQUE REFERENCES evidence (id),
    correction_reason text,
    -- Empty only when a device sent the value itself.
    recorded_by uuid REFERENCES person (id),
    -- The record's own number in the outside system, so the same log never loads twice.
    external_key varchar(200),
    idempotency_key varchar(128) NOT NULL,
    request_sha256 char(64) NOT NULL CHECK (request_sha256 ~ '^[0-9a-f]{64}$'),
    UNIQUE NULLS NOT DISTINCT (organisation_id, recorded_by, idempotency_key),
    UNIQUE (source_id, external_key),
    FOREIGN KEY (source_id, organisation_id) REFERENCES evidence_source (id, organisation_id),
    FOREIGN KEY (protocol_code, protocol_version) REFERENCES test_protocol (code, version),
    CHECK (observed_at <= recorded_at),
    CHECK ((protocol_code IS NULL) = (protocol_version IS NULL)),
    CHECK ((corrects_evidence_id IS NULL) = (correction_reason IS NULL)),
    CHECK (corrects_evidence_id IS DISTINCT FROM id),
    -- A measured capacity without a written protocol cannot be compared with anything.
    CHECK (NOT (kind = 'CAPACITY_TEST' AND basis = 'MEASURED') OR protocol_code IS NOT NULL)
);
CREATE INDEX ix_evidence_part ON evidence (component_instance_id, observed_at DESC);
CREATE INDEX ix_evidence_recorded ON evidence (recorded_at DESC);

CREATE TABLE evidence_value (
    evidence_id uuid NOT NULL REFERENCES evidence (id),
    property_code varchar(64) NOT NULL REFERENCES evidence_property (code),
    value numeric(19, 8) NOT NULL,
    uncertainty numeric(19, 8) CHECK (uncertainty >= 0),
    PRIMARY KEY (evidence_id, property_code)
);

CREATE FUNCTION fill_evidence_context() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE old evidence;
BEGIN
    SELECT i.id, i.drone_id INTO NEW.installation_id, NEW.drone_id FROM component_installation i
     WHERE i.component_instance_id = NEW.component_instance_id AND i.valid_range @> NEW.observed_at;
    IF NEW.recorded_by IS NULL AND NOT EXISTS (SELECT 1 FROM evidence_source x WHERE x.id = NEW.source_id AND x.kind IN ('LIVE_LINK', 'SIMULATOR')) THEN
        RAISE EXCEPTION 'Only a device or the simulator can record evidence without a person' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.basis <> 'SIMULATED' AND EXISTS (SELECT 1 FROM evidence_source x WHERE x.id = NEW.source_id AND x.kind = 'SIMULATOR') THEN
        RAISE EXCEPTION 'Evidence from the simulator is always labelled SIMULATED' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.corrects_evidence_id IS NOT NULL THEN
        SELECT * INTO old FROM evidence WHERE id = NEW.corrects_evidence_id;
        IF old.component_instance_id <> NEW.component_instance_id OR old.kind <> NEW.kind THEN
            RAISE EXCEPTION 'A correction must be about the same part and the same kind of evidence' USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER evidence_context BEFORE INSERT ON evidence FOR EACH ROW EXECUTE FUNCTION fill_evidence_context();

CREATE FUNCTION check_evidence_value() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p evidence_property; category text;
BEGIN
    SELECT * INTO p FROM evidence_property WHERE code = NEW.property_code;
    SELECT t.category INTO category FROM evidence e JOIN component_instance c ON c.id = e.component_instance_id JOIN component_type t ON t.id = c.component_type_id WHERE e.id = NEW.evidence_id;
    IF category <> p.component_category THEN RAISE EXCEPTION '% does not apply to a %', NEW.property_code, category USING ERRCODE = 'check_violation'; END IF;
    IF NEW.value NOT BETWEEN p.minimum AND p.maximum THEN
        RAISE EXCEPTION '% must be between % and % %', NEW.property_code, trim_scale(p.minimum), trim_scale(p.maximum), p.unit USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER evidence_value_check BEFORE INSERT ON evidence_value FOR EACH ROW EXECUTE FUNCTION check_evidence_value();

-- What counts today: every record that no later record corrects.
CREATE VIEW current_evidence WITH (security_invoker = true) AS
    SELECT e.* FROM evidence e WHERE NOT EXISTS (SELECT 1 FROM evidence c WHERE c.corrects_evidence_id = e.id);

CREATE TABLE part_assessment (
    id uuid PRIMARY KEY,
    component_instance_id uuid NOT NULL REFERENCES component_instance (id),
    kind varchar(24) NOT NULL CHECK (kind IN ('MEASURED_CAPACITY', 'ESTIMATED_CAPACITY')),
    method_code varchar(64) NOT NULL,
    method_version varchar(32) NOT NULL,
    status varchar(24) NOT NULL CHECK (status IN ('VALID', 'INSUFFICIENT_DATA', 'FAILED')),
    -- Share of the original capacity that is left: 0.82 means 82%. New packs can be slightly above 1.
    capacity_retention numeric(9, 6) CHECK (capacity_retention BETWEEN 0 AND 1.2),
    uncertainty numeric(9, 6) CHECK (uncertainty BETWEEN 0 AND 1),
    reasons text[] NOT NULL DEFAULT '{}',
    simulated boolean NOT NULL,
    input_sha256 char(64) NOT NULL CHECK (input_sha256 ~ '^[0-9a-f]{64}$'),
    result jsonb NOT NULL CHECK (jsonb_typeof(result) = 'object'),
    assessed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    assessed_by uuid REFERENCES person (id),
    CHECK ((status = 'VALID') = (capacity_retention IS NOT NULL)),
    CHECK (status = 'VALID' OR cardinality(reasons) > 0),
    -- An estimate without its uncertainty is not a result.
    CHECK (NOT (kind = 'ESTIMATED_CAPACITY' AND status = 'VALID') OR uncertainty IS NOT NULL)
);
CREATE INDEX ix_part_assessment_part ON part_assessment (component_instance_id, assessed_at DESC);
CREATE TABLE part_assessment_evidence (
    assessment_id uuid NOT NULL REFERENCES part_assessment (id),
    evidence_id uuid NOT NULL REFERENCES evidence (id),
    PRIMARY KEY (assessment_id, evidence_id)
);
CREATE FUNCTION check_assessment_evidence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM part_assessment a JOIN evidence e ON e.id = NEW.evidence_id
                    WHERE a.id = NEW.assessment_id AND a.component_instance_id = e.component_instance_id AND (a.simulated OR e.basis <> 'SIMULATED')) THEN
        RAISE EXCEPTION 'The evidence must be about the same part, and simulated evidence makes the result simulated' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER part_assessment_evidence_check BEFORE INSERT ON part_assessment_evidence FOR EACH ROW EXECUTE FUNCTION check_assessment_evidence();

-- Whoever wrote a record keeps it, for example a repair shop that must prove its own work later.
-- So the shop also keeps the name of the part. It sees nothing that others wrote after its access ended.
CREATE INDEX ix_evidence_author ON evidence (organisation_id, component_instance_id);
CREATE OR REPLACE FUNCTION known_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT component_instance_id FROM part_custody WHERE owner_organisation_id = app_organisation()
    UNION
    SELECT component_instance_id FROM part_custody WHERE holder_organisation_id = app_organisation()
    UNION
    SELECT i.component_instance_id FROM drone_custody c JOIN component_installation i ON i.drone_id = c.drone_id AND i.valid_range && c.valid_range
     WHERE c.owner_organisation_id = app_organisation()
    UNION
    SELECT component_instance_id FROM evidence WHERE organisation_id = app_organisation()
$$;

ALTER TABLE evidence_source ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON evidence_source FOR SELECT USING (organisation_id = app_organisation() OR id IN (SELECT source_id FROM evidence));
CREATE POLICY add ON evidence_source FOR INSERT WITH CHECK (organisation_id = app_organisation());
CREATE POLICY change ON evidence_source FOR UPDATE USING (organisation_id = app_organisation());
ALTER TABLE evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON evidence FOR SELECT USING (organisation_id = app_organisation() OR component_instance_id IN (SELECT my_parts()) OR (component_instance_id IN (SELECT former_parts()) AND was_my_part(component_instance_id, observed_at)));
CREATE POLICY add ON evidence FOR INSERT WITH CHECK (organisation_id = app_organisation() AND recorded_by IS NOT DISTINCT FROM app_person() AND component_instance_id IN (SELECT my_testable_parts()));
ALTER TABLE evidence_value ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON evidence_value FOR SELECT USING (EXISTS (SELECT 1 FROM evidence e WHERE e.id = evidence_id));
CREATE POLICY add ON evidence_value FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM evidence e WHERE e.id = evidence_id AND e.organisation_id = app_organisation()));
ALTER TABLE part_assessment ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON part_assessment FOR SELECT USING (organisation_id = app_organisation() OR component_instance_id IN (SELECT my_parts()) OR (component_instance_id IN (SELECT former_parts()) AND was_my_part(component_instance_id, assessed_at)));
CREATE POLICY add ON part_assessment FOR INSERT WITH CHECK (organisation_id = app_organisation() AND assessed_by IS NOT DISTINCT FROM app_person() AND component_instance_id IN (SELECT my_testable_parts()));
ALTER TABLE part_assessment_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON part_assessment_evidence FOR SELECT USING (EXISTS (SELECT 1 FROM part_assessment a WHERE a.id = assessment_id));
CREATE POLICY add ON part_assessment_evidence FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM part_assessment a WHERE a.id = assessment_id AND a.organisation_id = app_organisation()));
