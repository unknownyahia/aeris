-- One way in for every value: a person, a device with an account of its own, or the simulator.

-- What a flight says about the battery that flew.
INSERT INTO evidence_property (code, name, unit, minimum, maximum, component_category) VALUES
    ('FLIGHT_TIME', 'Time in the air', 'min', 0, 1440, 'BATTERY'),
    ('CHARGE_USED', 'Charge used during the flight', '%', 0, 100, 'BATTERY');

-- Every organisation has one simulator. AERIS adds it by itself with the first simulated flight.
CREATE UNIQUE INDEX uq_evidence_source_simulator ON evidence_source (organisation_id) WHERE kind = 'SIMULATOR';

-- A tester with an account of its own needs no person. One without an account still does.
CREATE OR REPLACE FUNCTION fill_evidence_context() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE old evidence; from_source evidence_source;
BEGIN
    SELECT i.id, i.drone_id INTO NEW.installation_id, NEW.drone_id FROM component_installation i
     WHERE i.component_instance_id = NEW.component_instance_id AND i.valid_range @> NEW.observed_at;
    SELECT * INTO from_source FROM evidence_source x WHERE x.id = NEW.source_id;
    IF NEW.recorded_by IS NULL AND from_source.kind IS DISTINCT FROM 'SIMULATOR' AND from_source.client_id IS NULL THEN
        RAISE EXCEPTION 'Only a device with an account or the simulator can record evidence without a person' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.basis <> 'SIMULATED' AND from_source.kind = 'SIMULATOR' THEN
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

-- Whoever runs AERIS connects an account with a tester ("aeris device"). The program itself can only read it.
DO $$ BEGIN
IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'aeris_app') THEN
    REVOKE INSERT, UPDATE ON evidence_source FROM aeris_app;
    GRANT INSERT (id, organisation_id, kind, name, maker, model, serial_number, calibration_reference, calibrated_until) ON evidence_source TO aeris_app;
    GRANT UPDATE (calibration_reference, calibrated_until, active) ON evidence_source TO aeris_app;
END IF;
END $$;
