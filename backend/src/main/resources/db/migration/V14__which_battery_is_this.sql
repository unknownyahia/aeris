-- Which battery is this, exactly? Numbers that are missing, worn, replaced, typed wrong or used twice, new
-- electronics that count from zero, and everything about handing a battery to somebody else.

-- ---------------------------------------------------------------------------------------------
-- How to compare numbers

-- People write a number with or without spaces and dashes, in small letters, and with the digits of their own script.
-- Two numbers are the same when they are equal here.
CREATE FUNCTION plain_number(number text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
    SELECT upper(regexp_replace(translate(normalize(number, NFKC), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789') COLLATE pg_c_utf8,
                                '[[:space:][:punct:]\u200B-\u200F\u2010-\u2015\u2212]', '', 'g'))
$$;
-- Signs that people mix up on a worn plate: O and 0, I and 1, S and 5, B and 8, Z and 2, G and 6. Only for a hint.
CREATE FUNCTION number_by_look(number text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
    SELECT translate(public.plain_number(number), 'OQILSBZG', '00115826')
$$;
-- The same model can stand in the lists of several organisations. The maker and his own name for it decide.
CREATE FUNCTION same_models(type uuid) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT type
    UNION
    SELECT t.id FROM component_type m JOIN component_type t ON t.category = m.category AND plain_number(t.manufacturer) = plain_number(m.manufacturer)
           AND (plain_number(t.type_code) = plain_number(m.type_code) OR plain_number(t.manufacturer_part_number) = plain_number(m.manufacturer_part_number))
     WHERE m.id = type
$$;

-- ---------------------------------------------------------------------------------------------
-- The part itself

-- Each organisation gives its own codes, so two of them can both have a BAT-0001, and nobody learns that from a refusal.
ALTER TABLE component_instance
    ADD COLUMN coded_by uuid DEFAULT app_organisation() REFERENCES organisation (id),
    -- Why there is no number to read. Empty when there is one. The text stands there for programs that do not ask.
    ADD COLUMN no_number_reason text DEFAULT 'Nobody was asked for a number when this part was registered' CHECK (btrim(no_number_reason) <> '');
UPDATE component_instance p SET coded_by = (SELECT c.owner_organisation_id FROM part_custody c WHERE c.component_instance_id = p.id ORDER BY c.valid_from LIMIT 1);
ALTER TABLE component_instance DROP CONSTRAINT component_instance_public_code_key;
CREATE UNIQUE INDEX uq_component_instance_code ON component_instance (coded_by, lower(public_code)) NULLS NOT DISTINCT;

-- Records that were loaded without an organisation get their place when somebody owns them.
CREATE FUNCTION code_belongs_to_owner() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    UPDATE component_instance SET coded_by = NEW.owner_organisation_id WHERE id = NEW.component_instance_id AND coded_by IS NULL;
    RETURN NULL;
END $$;
CREATE TRIGGER code_belongs_to_owner AFTER INSERT ON part_custody FOR EACH ROW EXECUTE FUNCTION code_belongs_to_owner();

-- The next free code of this organisation, BAT-0144 after BAT-0143. Two people who register at the same moment get two
-- codes: the second one waits for the first.
CREATE FUNCTION next_part_code(prefix text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE last bigint;
BEGIN
    IF app_organisation() IS NULL OR prefix !~ '^[A-Z0-9]{1,8}$' THEN RAISE EXCEPTION 'A code needs an organisation and a short word' USING ERRCODE = 'check_violation'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('part code ' || app_organisation() || ' ' || prefix, 0));
    SELECT max(substr(k.code, length(prefix) + 2)::bigint) INTO last FROM (
        SELECT p.public_code AS code FROM component_instance p WHERE p.coded_by = app_organisation()
        UNION ALL
        -- A code that somebody has changed still stands on the old sticker.
        SELECT n.value FROM part_identifier n JOIN component_instance p ON p.id = n.component_instance_id WHERE n.scheme = 'OWN_CODE' AND p.coded_by = app_organisation()) k
     WHERE k.code ~ ('^' || prefix || '-[0-9]{1,12}$');
    RETURN prefix || '-' || lpad((coalesce(last, 0) + 1)::text, greatest(4, length((coalesce(last, 0) + 1)::text)), '0');
END $$;

-- ---------------------------------------------------------------------------------------------
-- The numbers

-- WRONG: somebody typed it wrong. OWN_CODE: a former code of the part, which still stands on the old sticker.
ALTER TABLE part_identifier
    DROP CONSTRAINT part_identifier_status_check, DROP CONSTRAINT part_identifier_check, DROP CONSTRAINT part_identifier_scheme_check,
    ADD CONSTRAINT part_identifier_status_check CHECK (status IN ('ACTIVE', 'UNREADABLE', 'REPLACED', 'DISPUTED', 'WRONG')),
    ADD CONSTRAINT part_identifier_check CHECK ((status IN ('REPLACED', 'UNREADABLE', 'WRONG')) = (ended_at IS NOT NULL)),
    ADD CONSTRAINT part_identifier_scheme_check CHECK (scheme IN ('MAKER_SERIAL', 'ELECTRONICS_ID', 'GS1_DIGITAL_LINK', 'OTHER', 'OWN_CODE')),
    ADD CONSTRAINT part_identifier_says_something CHECK (plain_number(value) <> '');

-- Serial numbers that stand only on the part become numbers like all others. The second part with the same one is
-- disputed: a person has to look, AERIS does not guess.
INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value, status, note, recorded_at)
SELECT gen_random_uuid(), s.id, s.component_type_id, 'MAKER_SERIAL', s.number, CASE WHEN s.n > 1 OR s.taken THEN 'DISPUTED' ELSE 'ACTIVE' END,
       CASE WHEN s.n > 1 OR s.taken THEN 'Another part of the same model carries this number' END, s.created_at
  FROM (SELECT p.id, p.component_type_id, p.created_at, btrim(p.serial_number) AS number,
               row_number() OVER (PARTITION BY p.component_type_id, plain_number(p.serial_number) ORDER BY p.created_at, p.id) AS n,
               EXISTS (SELECT 1 FROM part_identifier o WHERE o.component_type_id = p.component_type_id AND o.scheme = 'MAKER_SERIAL' AND o.status = 'ACTIVE' AND plain_number(o.value) = plain_number(p.serial_number)) AS taken
          FROM component_instance p WHERE plain_number(p.serial_number) <> ''
           AND NOT EXISTS (SELECT 1 FROM part_identifier i WHERE i.component_instance_id = p.id AND i.scheme = 'MAKER_SERIAL')) s ORDER BY s.created_at, s.id;
-- Two numbers that differ only in a space or a dash are the same one from now on.
UPDATE part_identifier n SET status = 'DISPUTED', note = coalesce(n.note, 'Another part of the same model carries this number, written in another way')
 WHERE n.status = 'ACTIVE' AND EXISTS (SELECT 1 FROM part_identifier o WHERE o.status = 'ACTIVE' AND o.component_type_id = n.component_type_id AND o.scheme = n.scheme
                                          AND plain_number(o.value) = plain_number(n.value) AND (o.recorded_at, o.id) < (n.recorded_at, n.id));
DROP INDEX uq_part_identifier_active;
CREATE UNIQUE INDEX uq_part_identifier_active ON part_identifier (component_type_id, scheme, plain_number(value)) WHERE status = 'ACTIVE';
-- One number of a kind at a time: a second one either replaces the first, or one of them is wrong.
CREATE UNIQUE INDEX uq_part_identifier_one_of_a_kind ON part_identifier (component_instance_id, scheme) WHERE status = 'ACTIVE' AND scheme <> 'OTHER';
CREATE INDEX ix_part_identifier_plain ON part_identifier (plain_number(value));
CREATE INDEX ix_part_identifier_by_look ON part_identifier (number_by_look(value));
CREATE INDEX ix_part_identifier_part ON part_identifier (component_instance_id);
UPDATE component_instance p SET no_number_reason = NULL WHERE EXISTS (SELECT 1 FROM part_identifier n WHERE n.component_instance_id = p.id);

-- What a program of before writes: the serial number on the part itself. It becomes a number too.
CREATE FUNCTION number_or_reason() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.serial_number IS NOT NULL THEN NEW.no_number_reason := NULL; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER number_or_reason BEFORE INSERT ON component_instance FOR EACH ROW EXECUTE FUNCTION number_or_reason();
CREATE FUNCTION number_on_the_part() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE twice boolean := EXISTS (SELECT 1 FROM part_identifier o WHERE o.component_type_id = NEW.component_type_id AND o.scheme = 'MAKER_SERIAL' AND o.status = 'ACTIVE'
                                    AND plain_number(o.value) = plain_number(NEW.serial_number));
BEGIN
    INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value, status, note, recorded_by, recorded_at)
    VALUES (gen_random_uuid(), NEW.id, NEW.component_type_id, 'MAKER_SERIAL', btrim(NEW.serial_number), CASE WHEN twice THEN 'DISPUTED' ELSE 'ACTIVE' END,
            CASE WHEN twice THEN 'Another part of the same model carries this number' END, app_person(), NEW.created_at);
    RETURN NULL;
END $$;
CREATE TRIGGER number_on_the_part AFTER INSERT ON component_instance FOR EACH ROW WHEN (plain_number(NEW.serial_number) <> '') EXECUTE FUNCTION number_on_the_part();
-- And the other way round: the serial number on the part is always the one that counts now. A disputed one never stands there.
CREATE FUNCTION keep_serial_number() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE now_valid text := (SELECT left(n.value, 128) FROM part_identifier n WHERE n.component_instance_id = NEW.component_instance_id AND n.scheme = 'MAKER_SERIAL' AND n.status = 'ACTIVE' ORDER BY n.recorded_at DESC, n.id LIMIT 1);
BEGIN
    UPDATE component_instance SET serial_number = now_valid WHERE id = NEW.component_instance_id AND serial_number IS DISTINCT FROM now_valid;
    RETURN NULL;
END $$;
CREATE TRIGGER keep_serial_number AFTER INSERT OR UPDATE ON part_identifier FOR EACH ROW WHEN (NEW.scheme = 'MAKER_SERIAL') EXECUTE FUNCTION keep_serial_number();

-- No part without a number or a reason. Checked at the end, because the number is written after the part.
CREATE FUNCTION part_has_number_or_reason() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM component_instance p WHERE p.id = NEW.id AND p.no_number_reason IS NULL)
       AND NOT EXISTS (SELECT 1 FROM part_identifier n WHERE n.component_instance_id = NEW.id) THEN
        RAISE EXCEPTION 'A part needs a number, or the reason why it has none' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER part_has_number_or_reason AFTER INSERT OR UPDATE ON component_instance
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION part_has_number_or_reason();

-- Every change of a number stays readable: what it was, what it is now, why, and who said so.
CREATE TABLE part_identifier_change (
    id uuid PRIMARY KEY,
    part_identifier_id uuid NOT NULL REFERENCES part_identifier (id),
    component_instance_id uuid NOT NULL REFERENCES component_instance (id),
    was varchar(16) NOT NULL,
    was_note text,
    status varchar(16) NOT NULL,
    note text,
    changed_by uuid REFERENCES person (id),
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ix_part_identifier_change_part ON part_identifier_change (component_instance_id);
CREATE TRIGGER part_identifier_change_keeps_history BEFORE UPDATE OR DELETE ON part_identifier_change FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
CREATE FUNCTION change_of_a_number() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF (NEW.id, NEW.component_instance_id, NEW.component_type_id, NEW.scheme, NEW.value, NEW.recorded_at) IS DISTINCT FROM (OLD.id, OLD.component_instance_id, OLD.component_type_id, OLD.scheme, OLD.value, OLD.recorded_at)
       OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by THEN
        RAISE EXCEPTION 'A number is never changed. End it and record the right one' USING ERRCODE = 'restrict_violation';
    END IF;
    IF OLD.ended_at IS NOT NULL THEN RAISE EXCEPTION 'This number has ended. Record it again if it counts again' USING ERRCODE = 'restrict_violation'; END IF;
    IF NEW.status = OLD.status THEN RAISE EXCEPTION 'The number has this state already' USING ERRCODE = 'check_violation'; END IF;
    NEW.ended_at := CASE WHEN NEW.status IN ('REPLACED', 'UNREADABLE', 'WRONG') THEN clock_timestamp() END;
    INSERT INTO part_identifier_change (id, part_identifier_id, component_instance_id, was, was_note, status, note, changed_by)
    VALUES (gen_random_uuid(), OLD.id, OLD.component_instance_id, OLD.status, OLD.note, NEW.status, NEW.note, app_person());
    RETURN NEW;
END $$;
CREATE TRIGGER change_of_a_number BEFORE UPDATE ON part_identifier FOR EACH ROW EXECUTE FUNCTION change_of_a_number();
CREATE TRIGGER part_identifier_stays BEFORE DELETE ON part_identifier FOR EACH ROW EXECUTE FUNCTION refuse_history_change();

-- The old code stays findable when somebody gives the part a new one.
CREATE FUNCTION keep_old_code() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    NEW.coded_by := coalesce(app_organisation(), OLD.coded_by);
    INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value, status, note, recorded_by, ended_at)
    VALUES (gen_random_uuid(), OLD.id, OLD.component_type_id, 'OWN_CODE', OLD.public_code, 'REPLACED', 'The code of this part until then', app_person(), clock_timestamp());
    RETURN NEW;
END $$;
CREATE TRIGGER keep_old_code BEFORE UPDATE OF public_code ON component_instance FOR EACH ROW WHEN (NEW.public_code IS DISTINCT FROM OLD.public_code) EXECUTE FUNCTION keep_old_code();

-- ---------------------------------------------------------------------------------------------
-- A number that two parts carry

-- The parts of the same model with this number, or with one that looks like it. A part that this organisation never had
-- comes without its id: somebody may know that it exists, and nothing else.
CREATE FUNCTION parts_with_number(type uuid, number text) RETURNS TABLE (component_instance_id uuid, scheme text, value text, status text, same boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT CASE WHEN f.mine THEN f.component_instance_id END, CASE WHEN f.mine THEN f.scheme END, CASE WHEN f.mine THEN f.value END, CASE WHEN f.mine THEN f.status END, f.same FROM (
        SELECT n.component_instance_id, n.scheme, n.value, n.status, plain_number(n.value) = plain_number(number) AS same,
               n.component_instance_id IN (SELECT my_parts()) AS mine
          FROM part_identifier n
         WHERE number_by_look(n.value) = number_by_look(number) AND n.component_type_id IN (SELECT same_models(type)) AND n.status <> 'WRONG' AND n.scheme <> 'OWN_CODE') f
     WHERE f.mine OR (f.same AND f.status IN ('ACTIVE', 'DISPUTED'))
$$;
-- Is there a second part with a number of this one, and at least one of them is disputed?
CREATE FUNCTION number_is_used_twice(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT EXISTS (SELECT 1 FROM part_identifier n WHERE n.component_instance_id = p AND n.status = 'DISPUTED')
        OR EXISTS (SELECT 1 FROM part_identifier n JOIN part_identifier o ON plain_number(o.value) = plain_number(n.value) AND o.status = 'DISPUTED' AND o.component_instance_id <> p
                    WHERE n.component_instance_id = p AND n.status = 'ACTIVE' AND o.component_type_id IN (SELECT same_models(n.component_type_id)))
$$;
-- Both owners get a to-do, also when they do not know each other. It is done when the number is clear again.
CREATE FUNCTION remind_of_disputes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p record; begins boolean := NEW.status = 'DISPUTED';
BEGIN
    FOR p IN SELECT DISTINCT n.component_instance_id AS id, c.owner_organisation_id AS owner FROM part_identifier n
               JOIN part_custody c ON c.component_instance_id = n.component_instance_id AND c.valid_to IS NULL
              WHERE n.id = NEW.id OR (plain_number(n.value) = plain_number(NEW.value) AND n.status IN ('ACTIVE', 'DISPUTED') AND n.component_type_id IN (SELECT same_models(NEW.component_type_id))) LOOP
        IF number_is_used_twice(p.id) THEN
            IF begins THEN INSERT INTO work_item (id, organisation_id, component_instance_id, kind) VALUES (gen_random_uuid(), p.owner, p.id, 'IDENTITY_DISPUTED') ON CONFLICT DO NOTHING; END IF;
        ELSE
            UPDATE work_item SET status = 'DONE', closed_at = clock_timestamp(), closed_by = CASE WHEN p.owner = app_organisation() THEN app_person() END, closed_note = 'Only one part carries the number now'
             WHERE component_instance_id = p.id AND kind = 'IDENTITY_DISPUTED' AND status = 'OPEN';
        END IF;
    END LOOP;
    RETURN NULL;
END $$;
CREATE TRIGGER remind_of_disputes AFTER INSERT ON part_identifier FOR EACH ROW WHEN (NEW.status = 'DISPUTED') EXECUTE FUNCTION remind_of_disputes();
CREATE TRIGGER remind_of_disputes_again AFTER UPDATE ON part_identifier FOR EACH ROW EXECUTE FUNCTION remind_of_disputes();
-- Disputes of before.
INSERT INTO work_item (id, organisation_id, component_instance_id, kind)
SELECT gen_random_uuid(), c.owner_organisation_id, c.component_instance_id, 'IDENTITY_DISPUTED' FROM part_custody c WHERE c.valid_to IS NULL AND number_is_used_twice(c.component_instance_id) ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------------------------
-- New electronics in an old battery

-- The new electronics count from zero. AERIS adds what was there before, and says so.
CREATE TABLE electronics_change (
    id uuid PRIMARY KEY,
    component_instance_id uuid NOT NULL REFERENCES component_instance (id),
    changed_at timestamptz NOT NULL,
    -- All cycles of the battery until then, also those of electronics before the last ones.
    cycles_before integer NOT NULL CHECK (cycles_before BETWEEN 0 AND 100000),
    -- False when nobody could read the old electronics any more. Then there may have been more.
    cycles_are_exact boolean NOT NULL,
    note text,
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    recorded_by uuid REFERENCES person (id),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (component_instance_id, changed_at)
);
CREATE TRIGGER electronics_change_keeps_history BEFORE UPDATE OR DELETE ON electronics_change FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
ALTER TABLE electronics_change ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON electronics_change FOR SELECT USING (component_instance_id IN (SELECT my_parts()));
CREATE POLICY add ON electronics_change FOR INSERT WITH CHECK (component_instance_id IN (SELECT my_own_parts()) AND organisation_id = app_organisation() AND recorded_by = app_person());
-- The last number of cycles that a test has seen up to this moment, and since this moment.
CREATE FUNCTION cycles_seen(p uuid, moment timestamptz) RETURNS TABLE (before integer, after timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT (SELECT v.value::integer FROM current_evidence e JOIN evidence_value v ON v.evidence_id = e.id AND v.property_code = 'CYCLE_COUNT'
             WHERE e.component_instance_id = p AND e.observed_at <= moment ORDER BY e.observed_at DESC LIMIT 1),
           (SELECT max(e.observed_at) FROM current_evidence e JOIN evidence_value v ON v.evidence_id = e.id AND v.property_code = 'CYCLE_COUNT'
             WHERE e.component_instance_id = p AND e.observed_at > moment)
     WHERE p IN (SELECT my_own_parts())
$$;
-- A test keeps both: all cycles of the battery, and the number that stood on the display.
INSERT INTO evidence_property (code, name, unit, minimum, maximum, component_category) VALUES ('CYCLE_COUNTER', 'Cycles on the display, since the electronics were replaced', 'cycles', 0, 100000, 'BATTERY');

-- ---------------------------------------------------------------------------------------------
-- Facts about one battery: when it was made, first used, and so on. Every change stays readable.
CREATE TABLE battery_unit_history (
    id uuid PRIMARY KEY,
    component_instance_id uuid NOT NULL REFERENCES component_instance (id),
    changed_at timestamptz NOT NULL,
    changed_by uuid REFERENCES person (id),
    -- { "first_used_on": ["2025-01-10", "2025-02-10"] }: what it was, and what it is now.
    changes jsonb NOT NULL CHECK (jsonb_typeof(changes) = 'object')
);
CREATE INDEX ix_battery_unit_history_part ON battery_unit_history (component_instance_id);
CREATE TRIGGER battery_unit_history_keeps_history BEFORE UPDATE OR DELETE ON battery_unit_history FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
CREATE FUNCTION battery_unit_changes(old jsonb, new jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT coalesce(jsonb_object_agg(n.key, jsonb_build_array(old -> n.key, n.value)), '{}') FROM jsonb_each(new) n
     WHERE n.key NOT IN ('component_instance_id', 'changed_by', 'changed_at') AND n.value IS DISTINCT FROM coalesce(old -> n.key, 'null')
$$;
CREATE FUNCTION keep_battery_unit_history() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE changes jsonb := battery_unit_changes(CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END, to_jsonb(NEW));
BEGIN
    IF changes <> '{}' THEN
        INSERT INTO battery_unit_history (id, component_instance_id, changed_at, changed_by, changes) VALUES (gen_random_uuid(), NEW.component_instance_id, NEW.changed_at, NEW.changed_by, changes);
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER keep_battery_unit_history AFTER INSERT OR UPDATE ON battery_unit FOR EACH ROW EXECUTE FUNCTION keep_battery_unit_history();
INSERT INTO battery_unit_history (id, component_instance_id, changed_at, changed_by, changes)
SELECT gen_random_uuid(), u.component_instance_id, u.changed_at, u.changed_by, battery_unit_changes(NULL, to_jsonb(u)) FROM battery_unit u;

ALTER TABLE part_identifier_change ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON part_identifier_change FOR SELECT USING (component_instance_id IN (SELECT my_parts()) OR component_instance_id IN (SELECT known_parts()));
ALTER TABLE battery_unit_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON battery_unit_history FOR SELECT USING (component_instance_id IN (SELECT my_parts()));

-- A guest with a permission may add tests. What the battery is, only the owner and whoever has it in hand can say.
DROP POLICY change ON component_instance;
CREATE POLICY change ON component_instance FOR UPDATE USING (id IN (SELECT my_own_parts()));
DROP POLICY add ON part_identifier;
CREATE POLICY add ON part_identifier FOR INSERT WITH CHECK (component_instance_id IN (SELECT my_own_parts()));
DROP POLICY change ON part_identifier;
CREATE POLICY change ON part_identifier FOR UPDATE USING (component_instance_id IN (SELECT my_own_parts()));
DROP POLICY add ON battery_unit;
CREATE POLICY add ON battery_unit FOR INSERT WITH CHECK (component_instance_id IN (SELECT my_own_parts()));
DROP POLICY change ON battery_unit;
CREATE POLICY change ON battery_unit FOR UPDATE USING (component_instance_id IN (SELECT my_own_parts()));

-- ---------------------------------------------------------------------------------------------
-- The seals. What a battery is belongs to its protected history, not only what happened to it.
CREATE OR REPLACE FUNCTION record_fingerprint(t text, id uuid) RETURNS char(64) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE body jsonb; files jsonb; key text := CASE WHEN t IN ('maintenance_event', 'replacement_event', 'removal_event') THEN 'lifecycle_event_id' WHEN t = 'battery_unit' THEN 'component_instance_id' ELSE 'id' END;
BEGIN
    EXECUTE format('SELECT to_jsonb(r) FROM %I r WHERE r.%I = $1', t, key) INTO body USING id;
    IF t = 'evidence' THEN
        body := body || jsonb_build_object('values', (SELECT coalesce(jsonb_object_agg(v.property_code, jsonb_build_array(v.value, v.uncertainty)), '{}') FROM evidence_value v WHERE v.evidence_id = record_fingerprint.id));
        SELECT jsonb_agg(f.sha256 ORDER BY f.sha256) INTO files FROM evidence_file x JOIN stored_file f ON f.id = x.file_id WHERE x.evidence_id = record_fingerprint.id;
        IF files IS NOT NULL THEN body := body || jsonb_build_object('files', files); END IF;
    ELSIF t = 'part_assessment' THEN
        body := body || jsonb_build_object('evidence', (SELECT coalesce(jsonb_agg(a.evidence_id ORDER BY a.evidence_id), '[]') FROM part_assessment_evidence a WHERE a.assessment_id = record_fingerprint.id));
    ELSIF t = 'component_instance' THEN
        -- The version is a counter, and the serial number is a copy of a number that has its own seal.
        body := body - ARRAY['version', 'serial_number'];
    END IF;
    RETURN sha256_hex(body::text);
END $$;
-- Its name comes first in the alphabet, so the part itself is the first record of its own history.
CREATE TRIGGER first_seal AFTER INSERT OR UPDATE OF component_type_id, public_code, coded_by, no_number_reason, status, created_at, retired_at ON component_instance FOR EACH ROW EXECUTE FUNCTION seal_record('id', 'id');
CREATE TRIGGER seal AFTER INSERT ON part_identifier_change FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');
CREATE TRIGGER seal AFTER INSERT ON electronics_change FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');
CREATE TRIGGER seal AFTER INSERT OR UPDATE ON battery_unit FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'component_instance_id');
CREATE TRIGGER seal AFTER INSERT ON battery_unit_history FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');
-- Records that are older than this file get their seal now.
SELECT add_seal(id, 'component_instance', id) FROM component_instance ORDER BY created_at, id;
SELECT add_seal(component_instance_id, 'battery_unit', component_instance_id) FROM battery_unit ORDER BY changed_at, component_instance_id;
SELECT add_seal(component_instance_id, 'battery_unit_history', id) FROM battery_unit_history ORDER BY changed_at, id;
SELECT add_seal(c.component_instance_id, 'part_identifier_change', c.id) FROM part_identifier_change c WHERE NOT EXISTS (SELECT 1 FROM history_seal s WHERE s.record_id = c.id AND s.asset_id = c.component_instance_id) ORDER BY c.changed_at;

CREATE OR REPLACE FUNCTION records_without_seal(asset uuid) RETURNS TABLE (table_name text, record_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT r.source, r.id FROM (
        SELECT 'evidence' AS source, id FROM evidence WHERE component_instance_id = asset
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

-- ---------------------------------------------------------------------------------------------
-- Partners. Organisations cannot see each other. Whoever wants to receive a battery gives the other one this code.
CREATE FUNCTION new_partner_code() RETURNS text LANGUAGE sql VOLATILE SET search_path = public, pg_temp AS $$
    SELECT string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', 1 + get_byte(r.b, i) % 32, 1), '') FROM (SELECT uuid_send(gen_random_uuid()) AS b) r, unnest(ARRAY[0, 1, 2, 3, 4, 5, 9, 10, 11, 12]) i
$$;
ALTER TABLE organisation ADD COLUMN partner_code varchar(10) NOT NULL DEFAULT new_partner_code() UNIQUE CHECK (partner_code ~ '^[0-9A-HJKMNP-TV-Z]{10}$');
CREATE FUNCTION find_partner(code text) RETURNS TABLE (id uuid, name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT o.id, o.name FROM organisation o WHERE o.partner_code = translate(plain_number(code), 'OILU', '011V') AND o.status = 'ACTIVE' AND o.id <> app_organisation()
$$;
-- Organisations that this one already works with: something was shared, sold or handed over.
CREATE FUNCTION known_partners() RETURNS TABLE (id uuid, name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT o.id, o.name FROM organisation o WHERE o.status = 'ACTIVE' AND o.id <> app_organisation() AND o.id IN (
        SELECT grantee_organisation_id FROM access_grant WHERE grantor_organisation_id = app_organisation()
        UNION SELECT grantor_organisation_id FROM access_grant WHERE grantee_organisation_id = app_organisation()
        UNION SELECT c.holder_organisation_id FROM part_custody c WHERE c.owner_organisation_id = app_organisation()
        UNION SELECT c.owner_organisation_id FROM part_custody c WHERE c.holder_organisation_id = app_organisation()
        UNION SELECT n.owner_organisation_id FROM part_custody c JOIN part_custody n ON n.component_instance_id = c.component_instance_id AND n.valid_from = c.valid_to WHERE c.owner_organisation_id = app_organisation())
     ORDER BY lower(o.name), o.id
$$;

-- After a sale, what the old owner had allowed or still had to do for this part ends too.
CREATE FUNCTION end_of_ownership(p uuid, d uuid, old_owner uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    UPDATE access_grant SET revoked_at = greatest(clock_timestamp(), valid_from), revoked_by = app_person()
     WHERE grantor_organisation_id = old_owner AND (component_instance_id = p OR drone_id = d) AND revoked_at IS NULL AND valid_to > clock_timestamp();
    UPDATE work_item SET status = 'DISMISSED', closed_at = clock_timestamp(), closed_by = app_person(), closed_note = 'It belongs to another organisation now'
     WHERE organisation_id = old_owner AND (component_instance_id = p OR drone_id = d) AND status = 'OPEN';
END $$;
CREATE OR REPLACE FUNCTION transfer_part(new_id uuid, p uuid, new_owner uuid, new_holder uuid, at timestamptz, why text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE cur part_custody;
BEGIN
    SELECT * INTO cur FROM part_custody WHERE component_instance_id = p AND valid_to IS NULL FOR UPDATE;
    IF cur.owner_organisation_id IS DISTINCT FROM app_organisation() THEN RAISE EXCEPTION 'Only the owner can transfer a part' USING ERRCODE = 'insufficient_privilege'; END IF;
    IF new_owner <> cur.owner_organisation_id AND EXISTS (SELECT 1 FROM component_installation i WHERE i.component_instance_id = p AND i.valid_to IS NULL) THEN
        RAISE EXCEPTION 'Remove the part from its drone before you sell it' USING ERRCODE = 'check_violation';
    END IF;
    IF (SELECT count(*) FROM organisation o WHERE o.id IN (new_owner, new_holder) AND o.status = 'ACTIVE') <> (CASE WHEN new_owner = new_holder THEN 1 ELSE 2 END) THEN
        RAISE EXCEPTION 'This organisation does not exist in AERIS' USING ERRCODE = 'check_violation';
    END IF;
    IF (new_owner, new_holder) = (cur.owner_organisation_id, cur.holder_organisation_id) THEN RAISE EXCEPTION 'The part is there already' USING ERRCODE = 'check_violation'; END IF;
    UPDATE part_custody SET valid_to = at WHERE id = cur.id;
    INSERT INTO part_custody (id, component_instance_id, owner_organisation_id, holder_organisation_id, valid_from, reason, recorded_by)
    VALUES (new_id, p, new_owner, new_holder, at, why, app_person());
    IF new_owner <> cur.owner_organisation_id THEN PERFORM end_of_ownership(p, NULL, cur.owner_organisation_id); END IF;
END $$;
CREATE OR REPLACE FUNCTION transfer_drone(d uuid, new_owner uuid, at timestamptz, why text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE cur drone_custody; part uuid;
BEGIN
    SELECT * INTO cur FROM drone_custody WHERE drone_id = d AND valid_to IS NULL FOR UPDATE;
    IF cur.owner_organisation_id IS DISTINCT FROM app_organisation() THEN RAISE EXCEPTION 'Only the owner can transfer a drone' USING ERRCODE = 'insufficient_privilege'; END IF;
    UPDATE drone SET fleet_id = NULL WHERE id = d AND fleet_id IS NOT NULL;
    UPDATE drone_custody SET valid_to = at WHERE id = cur.id;
    INSERT INTO drone_custody (id, drone_id, owner_organisation_id, valid_from, reason, recorded_by) VALUES (gen_random_uuid(), d, new_owner, at, why, app_person());
    PERFORM end_of_ownership(NULL, d, cur.owner_organisation_id);
    FOR part IN SELECT i.component_instance_id FROM component_installation i JOIN part_custody c ON c.component_instance_id = i.component_instance_id AND c.valid_to IS NULL
                 WHERE i.drone_id = d AND i.valid_to IS NULL AND c.owner_organisation_id = cur.owner_organisation_id LOOP
        UPDATE part_custody SET valid_to = at WHERE component_instance_id = part AND valid_to IS NULL;
        INSERT INTO part_custody (id, component_instance_id, owner_organisation_id, holder_organisation_id, valid_from, reason, recorded_by)
        VALUES (gen_random_uuid(), part, new_owner, new_owner, at, why, app_person());
        PERFORM end_of_ownership(part, NULL, cur.owner_organisation_id);
    END LOOP;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION plain_number(text), number_by_look(text), same_models(uuid), code_belongs_to_owner(), next_part_code(text), number_or_reason(), number_on_the_part(), keep_serial_number(),
        part_has_number_or_reason(), change_of_a_number(), keep_old_code(), parts_with_number(uuid, text), number_is_used_twice(uuid), remind_of_disputes(), cycles_seen(uuid, timestamptz),
        battery_unit_changes(jsonb, jsonb), keep_battery_unit_history(), new_partner_code(), find_partner(text), known_partners(), end_of_ownership(uuid, uuid, uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION plain_number(text), number_by_look(text), next_part_code(text), parts_with_number(uuid, text), number_is_used_twice(uuid), cycles_seen(uuid, timestamptz),
        new_partner_code(), find_partner(text), known_partners() TO aeris_app;
    GRANT SELECT ON part_identifier_change, battery_unit_history TO aeris_app;
    GRANT SELECT, INSERT ON electronics_change TO aeris_app;
    GRANT UPDATE (partner_code) ON organisation TO aeris_app;
END $$;
