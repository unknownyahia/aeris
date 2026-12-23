-- History can grow, but nobody can quietly change it.

CREATE FUNCTION refuse_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% keeps history: add a new record instead of changing an old one', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
END $$;
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['lifecycle_event', 'maintenance_event', 'replacement_event', 'removal_event', 'evidence', 'evidence_value', 'part_assessment', 'part_assessment_evidence'] LOOP
        EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION refuse_history_change()', t || '_keeps_history', t);
    END LOOP;
END $$;

-- An installation changes exactly once: when the part comes out.
CREATE FUNCTION close_installation_once() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'component_installation keeps history: close it instead of deleting it' USING ERRCODE = 'restrict_violation'; END IF;
    IF OLD.valid_to IS NOT NULL THEN RAISE EXCEPTION 'This installation is already closed and cannot change' USING ERRCODE = 'restrict_violation'; END IF;
    IF (NEW.id, NEW.drone_id, NEW.component_instance_id, NEW.slot_code, NEW.valid_from, NEW.installed_lifecycle_version)
       IS DISTINCT FROM (OLD.id, OLD.drone_id, OLD.component_instance_id, OLD.slot_code, OLD.valid_from, OLD.installed_lifecycle_version) THEN
        RAISE EXCEPTION 'Only the end of an installation can be written' USING ERRCODE = 'restrict_violation';
    END IF;
    IF NEW.valid_to IS NOT NULL AND NEW.removed_lifecycle_version IS NULL THEN RAISE EXCEPTION 'A closed installation needs its lifecycle version' USING ERRCODE = 'restrict_violation'; END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER component_installation_closes_once BEFORE UPDATE OR DELETE ON component_installation FOR EACH ROW EXECUTE FUNCTION close_installation_once();

-- Same rule for ownership.
CREATE FUNCTION close_custody_once() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' OR OLD.valid_to IS NOT NULL OR NEW.valid_to IS NULL
       OR (to_jsonb(NEW) - 'valid_to' - 'valid_range') IS DISTINCT FROM (to_jsonb(OLD) - 'valid_to' - 'valid_range') THEN
        RAISE EXCEPTION '% keeps history: only the end of an open row can be written', TG_TABLE_NAME USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER drone_custody_closes_once BEFORE UPDATE OR DELETE ON drone_custody FOR EACH ROW EXECUTE FUNCTION close_custody_once();
CREATE TRIGGER part_custody_closes_once BEFORE UPDATE OR DELETE ON part_custody FOR EACH ROW EXECUTE FUNCTION close_custody_once();

-- ---------------------------------------------------------------------------------------------
-- The seal: one chain per drone and per part. Each link contains the hash of the record and of the link before it.
-- What it proves: a change made behind the triggers' back becomes visible.
-- What it does not prove: honesty of someone who can rewrite the whole database AND the saved checkpoints.
-- So save every checkpoint outside this database.
CREATE TABLE history_chain (
    asset_id uuid PRIMARY KEY,
    length bigint NOT NULL,
    head_sha256 char(64) NOT NULL
);
CREATE TABLE history_seal (
    asset_id uuid NOT NULL REFERENCES history_chain (asset_id),
    position bigint NOT NULL,
    table_name text NOT NULL,
    record_id uuid NOT NULL,
    record_sha256 char(64) NOT NULL,
    link_sha256 char(64) NOT NULL,
    sealed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY (asset_id, position)
);
CREATE INDEX ix_history_seal_record ON history_seal (record_id, position);

CREATE FUNCTION sha256_hex(t text) RETURNS char(64) LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$ SELECT encode(sha256(convert_to(t, 'UTF8')), 'hex')::char(64) $$;

-- The fingerprint of one record as it stands now. Evidence includes its values, an assessment includes its evidence.
CREATE FUNCTION record_fingerprint(t text, id uuid) RETURNS char(64) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp SET timezone = 'UTC' AS $$
DECLARE body jsonb; key text := CASE WHEN t IN ('maintenance_event', 'replacement_event', 'removal_event') THEN 'lifecycle_event_id' ELSE 'id' END;
BEGIN
    EXECUTE format('SELECT to_jsonb(r) FROM %I r WHERE r.%I = $1', t, key) INTO body USING id;
    IF t = 'evidence' THEN
        body := body || jsonb_build_object('values', (SELECT coalesce(jsonb_object_agg(v.property_code, jsonb_build_array(v.value, v.uncertainty)), '{}') FROM evidence_value v WHERE v.evidence_id = id));
    ELSIF t = 'part_assessment' THEN
        body := body || jsonb_build_object('evidence', (SELECT coalesce(jsonb_agg(a.evidence_id ORDER BY a.evidence_id), '[]') FROM part_assessment_evidence a WHERE a.assessment_id = id));
    END IF;
    RETURN sha256_hex(body::text);
END $$;

CREATE FUNCTION seal_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE j jsonb := to_jsonb(NEW); asset uuid := (j ->> TG_ARGV[0])::uuid; record uuid := (j ->> TG_ARGV[1])::uuid; h char(64); c history_chain; link char(64);
BEGIN
    h := record_fingerprint(TG_TABLE_NAME, record);
    INSERT INTO history_chain (asset_id, length, head_sha256) VALUES (asset, 0, repeat('0', 64)) ON CONFLICT DO NOTHING;
    SELECT * INTO c FROM history_chain WHERE asset_id = asset FOR UPDATE;
    link := sha256_hex(c.head_sha256 || '|' || (c.length + 1) || '|' || TG_TABLE_NAME || '|' || record || '|' || h);
    INSERT INTO history_seal (asset_id, position, table_name, record_id, record_sha256, link_sha256) VALUES (asset, c.length + 1, TG_TABLE_NAME, record, h, link);
    UPDATE history_chain SET length = c.length + 1, head_sha256 = link WHERE asset_id = asset;
    RETURN NULL;
END $$;
CREATE TRIGGER seal AFTER INSERT ON lifecycle_event FOR EACH ROW EXECUTE FUNCTION seal_record('drone_id', 'id');
CREATE TRIGGER seal AFTER INSERT ON maintenance_event FOR EACH ROW EXECUTE FUNCTION seal_record('drone_id', 'lifecycle_event_id');
CREATE TRIGGER seal AFTER INSERT ON replacement_event FOR EACH ROW EXECUTE FUNCTION seal_record('drone_id', 'lifecycle_event_id');
CREATE TRIGGER seal AFTER INSERT ON removal_event FOR EACH ROW EXECUTE FUNCTION seal_record('drone_id', 'lifecycle_event_id');
CREATE TRIGGER seal AFTER INSERT OR UPDATE ON component_installation FOR EACH ROW EXECUTE FUNCTION seal_record('drone_id', 'id');
CREATE TRIGGER seal AFTER INSERT OR UPDATE ON drone_custody FOR EACH ROW EXECUTE FUNCTION seal_record('drone_id', 'id');
CREATE TRIGGER seal AFTER INSERT OR UPDATE ON part_custody FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');
-- These two wait until the end of the transaction, when their values and links are complete.
CREATE CONSTRAINT TRIGGER seal AFTER INSERT ON evidence DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');
CREATE CONSTRAINT TRIGGER seal AFTER INSERT ON part_assessment DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');

-- Once sealed, nothing can be added to a test or an assessment either.
CREATE FUNCTION refuse_after_seal() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM history_seal s WHERE s.record_id = (to_jsonb(NEW) ->> TG_ARGV[0])::uuid) THEN
        RAISE EXCEPTION 'This record is complete. Add a correction instead' USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER only_before_seal BEFORE INSERT ON evidence_value FOR EACH ROW EXECUTE FUNCTION refuse_after_seal('evidence_id');
CREATE TRIGGER only_before_seal BEFORE INSERT ON part_assessment_evidence FOR EACH ROW EXECUTE FUNCTION refuse_after_seal('assessment_id');

-- Returns one row per problem. No rows means the history is intact.
CREATE FUNCTION check_history(asset uuid) RETURNS TABLE (position_in_chain bigint, table_name text, record_id uuid, problem text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
#variable_conflict use_column
DECLARE s history_seal; before char(64) := repeat('0', 64); n bigint := 0; now_hash char(64);
BEGIN
    FOR s IN SELECT * FROM history_seal WHERE asset_id = asset ORDER BY position LOOP
        n := n + 1;
        IF s.position <> n OR s.link_sha256 <> sha256_hex(before || '|' || s.position || '|' || s.table_name || '|' || s.record_id || '|' || s.record_sha256) THEN
            RETURN QUERY SELECT s.position, s.table_name, s.record_id, 'the chain is broken here'::text; RETURN;
        END IF;
        before := s.link_sha256;
        IF NOT EXISTS (SELECT 1 FROM history_seal l WHERE l.record_id = s.record_id AND l.table_name = s.table_name AND l.position > s.position AND l.asset_id = asset) THEN
            now_hash := record_fingerprint(s.table_name, s.record_id);
            IF now_hash IS NULL THEN RETURN QUERY SELECT s.position, s.table_name, s.record_id, 'the record is missing'::text;
            ELSIF now_hash <> s.record_sha256 THEN RETURN QUERY SELECT s.position, s.table_name, s.record_id, 'the record was changed'::text; END IF;
        END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM history_chain c WHERE c.asset_id = asset AND (c.length <> n OR c.head_sha256 <> before)) THEN
        RETURN QUERY SELECT n, 'history_chain'::text, asset, 'links are missing at the end'::text;
    END IF;
END $$;

-- Cuts all histories into equal groups, so a nightly job can check one group and is through after a month.
CREATE FUNCTION history_slice(n integer, groups integer) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ SELECT asset_id FROM history_chain WHERE abs(hashtextextended(asset_id::text, 0) % groups) = n $$;

-- One fingerprint of all chains. Send it out of the building every day.
CREATE TABLE history_checkpoint (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    taken_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    chains bigint NOT NULL,
    links bigint NOT NULL,
    fingerprint char(64) NOT NULL,
    stored_outside_at timestamptz,
    stored_outside_where text
);
CREATE FUNCTION take_history_checkpoint() RETURNS history_checkpoint LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS $$
    INSERT INTO history_checkpoint (chains, links, fingerprint)
    SELECT count(*), coalesce(sum(length), 0), sha256_hex(coalesce(string_agg(asset_id || ':' || length || ':' || head_sha256, E'\n' ORDER BY asset_id), '')) FROM history_chain
    RETURNING *
$$;
CREATE TRIGGER history_seal_keeps_history BEFORE UPDATE OR DELETE ON history_seal FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
ALTER TABLE history_chain ENABLE ROW LEVEL SECURITY;
ALTER TABLE history_seal ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON history_chain FOR SELECT USING (asset_id IN (SELECT my_drones()) OR asset_id IN (SELECT my_parts()));
CREATE POLICY see ON history_seal FOR SELECT USING (asset_id IN (SELECT my_drones()) OR asset_id IN (SELECT my_parts()));
