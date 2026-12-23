-- The whole history of a part stands in one chain, everybody who may see the part can read and check it, and
-- every night one fingerprint of all histories leaves the database.

-- One link more. Only triggers call this.
CREATE FUNCTION add_seal(asset uuid, source text, record uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE h char(64) := record_fingerprint(source, record); c history_chain; link char(64);
BEGIN
    INSERT INTO history_chain (asset_id, length, head_sha256) VALUES (asset, 0, repeat('0', 64)) ON CONFLICT DO NOTHING;
    SELECT * INTO c FROM history_chain WHERE asset_id = asset FOR UPDATE;
    link := sha256_hex(c.head_sha256 || '|' || (c.length + 1) || '|' || source || '|' || record || '|' || h);
    -- Always later than the last checkpoint, even when somebody has set the clock back.
    INSERT INTO history_seal (asset_id, position, table_name, record_id, record_sha256, link_sha256, sealed_at)
    VALUES (asset, c.length + 1, source, record, h, link,
            greatest(clock_timestamp(), (SELECT p.taken_at + interval '1 microsecond' FROM history_checkpoint p ORDER BY p.id DESC LIMIT 1)));
    UPDATE history_chain SET length = c.length + 1, head_sha256 = link WHERE asset_id = asset;
END $$;
CREATE OR REPLACE FUNCTION seal_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE j jsonb := to_jsonb(NEW);
BEGIN
    PERFORM add_seal((j ->> TG_ARGV[0])::uuid, TG_TABLE_NAME, (j ->> TG_ARGV[1])::uuid);
    RETURN NULL;
END $$;

-- Where a part was belongs to the history of the part too, and so do its numbers and how a decision turned out.
CREATE TRIGGER seal_of_part AFTER INSERT OR UPDATE ON component_installation FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');
CREATE TRIGGER seal AFTER INSERT OR UPDATE ON part_identifier FOR EACH ROW EXECUTE FUNCTION seal_record('component_instance_id', 'id');
CREATE FUNCTION seal_outcome() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    PERFORM add_seal((SELECT d.component_instance_id FROM decision d WHERE d.id = NEW.decision_id), 'decision_outcome', NEW.id);
    RETURN NULL;
END $$;
CREATE TRIGGER seal AFTER INSERT ON decision_outcome FOR EACH ROW EXECUTE FUNCTION seal_outcome();
-- Records of these kinds that are older than this file get their seal now.
SELECT add_seal(component_instance_id, 'component_installation', id) FROM component_installation ORDER BY valid_from;
SELECT add_seal(component_instance_id, 'part_identifier', id) FROM part_identifier ORDER BY recorded_at;
SELECT add_seal(d.component_instance_id, 'decision_outcome', o.id) FROM decision_outcome o JOIN decision d ON d.id = o.decision_id ORDER BY o.recorded_at;

-- Somebody who switches the triggers off can also slip a new record in. It has no seal.
CREATE FUNCTION records_without_seal(asset uuid) RETURNS TABLE (table_name text, record_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT r.source, r.id FROM (
        SELECT 'evidence' AS source, id FROM evidence WHERE component_instance_id = asset
        UNION ALL SELECT 'part_assessment', id FROM part_assessment WHERE component_instance_id = asset
        UNION ALL SELECT 'part_custody', id FROM part_custody WHERE component_instance_id = asset
        UNION ALL SELECT 'part_identifier', id FROM part_identifier WHERE component_instance_id = asset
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
-- Returns one row per problem. No rows means the history is intact.
CREATE OR REPLACE FUNCTION check_history(asset uuid) RETURNS TABLE (position_in_chain bigint, table_name text, record_id uuid, problem text)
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
    RETURN QUERY SELECT n + row_number() OVER (ORDER BY r.table_name, r.record_id), r.table_name, r.record_id, 'the record has no seal'::text FROM records_without_seal(asset) r;
END $$;

-- ---------------------------------------------------------------------------------------------
-- The checkpoint. It waits for records that are being saved right now, so its time and its fingerprint fit together exactly.
CREATE OR REPLACE FUNCTION take_history_checkpoint() RETURNS history_checkpoint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE made history_checkpoint;
BEGIN
    LOCK TABLE history_chain IN SHARE MODE;
    INSERT INTO history_checkpoint (chains, links, fingerprint)
    SELECT count(*), coalesce(sum(length), 0), sha256_hex(coalesce(string_agg(asset_id || ':' || length || ':' || head_sha256, E'\n' ORDER BY asset_id), '')) FROM history_chain
    RETURNING * INTO made;
    RETURN made;
END $$;
-- The same fingerprint for a moment in the past, worked out from the seals of today. Whoever changes an old record, and even
-- repairs all links behind it, can never make it equal to the checkpoint that was stored outside on that day.
CREATE FUNCTION history_fingerprint_at(moment timestamptz) RETURNS TABLE (chains bigint, links bigint, fingerprint char(64))
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT count(*), coalesce(sum(s.position), 0)::bigint, sha256_hex(coalesce(string_agg(s.asset_id || ':' || s.position || ':' || s.link_sha256, E'\n' ORDER BY s.asset_id), ''))
      FROM (SELECT DISTINCT ON (l.asset_id) l.asset_id, l.position, l.link_sha256 FROM history_seal l WHERE l.sealed_at <= moment ORDER BY l.asset_id, l.position DESC) s
$$;

-- Which nightly job has worked for which night. Whoever takes the row does the work, so two servers never do the same.
CREATE TABLE background_job (
    name varchar(64) PRIMARY KEY,
    night date NOT NULL,
    started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    finished_at timestamptz,
    said text,
    -- The last night that was finished, so a computer that was off can catch up.
    done_until date
);
-- What the nightly check found. Nothing repairs it by itself: a person has to look.
CREATE TABLE history_alarm (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    asset_id uuid NOT NULL,
    position bigint NOT NULL,
    table_name text NOT NULL,
    record_id uuid NOT NULL,
    problem text NOT NULL,
    found_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (asset_id, position, table_name, problem)
);

-- ---------------------------------------------------------------------------------------------
-- The past of a drone or a part, for everybody who may see it today. After a sale, the new owner reads who had it before.
CREATE FUNCTION past_of_drone(d uuid) RETURNS TABLE (id uuid, owner_organisation_id uuid, valid_from timestamptz, valid_to timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.id, c.owner_organisation_id, c.valid_from, c.valid_to FROM drone_custody c WHERE c.drone_id = d AND d IN (SELECT my_drones())
$$;
-- A guest reads only who has it now. The reason is for those who were part of it.
CREATE FUNCTION past_of_part(p uuid) RETURNS TABLE (id uuid, owner_organisation_id uuid, holder_organisation_id uuid, valid_from timestamptz, valid_to timestamptz, reason text, recorded_by uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.id, c.owner_organisation_id, c.holder_organisation_id, c.valid_from, c.valid_to,
           CASE WHEN app_organisation() IN (c.owner_organisation_id, c.holder_organisation_id) THEN c.reason END, c.recorded_by
      FROM part_custody c WHERE c.component_instance_id = p AND (p IN (SELECT my_own_parts()) OR (c.valid_to IS NULL AND p IN (SELECT my_parts())))
$$;
-- When the part was in a drone. The drone itself stays hidden when it belongs to somebody else.
CREATE FUNCTION installations_of_part(p uuid) RETURNS TABLE (id uuid, drone_id uuid, slot_code text, valid_from timestamptz, valid_to timestamptz, installed_lifecycle_version bigint, removed_lifecycle_version bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT i.id, CASE WHEN i.drone_id IN (SELECT my_drones()) OR (i.drone_id IN (SELECT former_drones()) AND was_my_drone(i.drone_id, i.valid_from)) THEN i.drone_id END,
           i.slot_code, i.valid_from, i.valid_to, i.installed_lifecycle_version, i.removed_lifecycle_version
      FROM component_installation i WHERE i.component_instance_id = p AND p IN (SELECT my_parts())
$$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION add_seal(uuid, text, uuid), seal_outcome(), records_without_seal(uuid), history_fingerprint_at(timestamptz), past_of_drone(uuid), past_of_part(uuid), installations_of_part(uuid) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION past_of_drone(uuid), past_of_part(uuid), installations_of_part(uuid) TO aeris_app;
    GRANT EXECUTE ON FUNCTION history_fingerprint_at(timestamptz) TO aeris_retention;
    GRANT SELECT, INSERT, UPDATE ON background_job TO aeris_retention;
    GRANT SELECT, INSERT ON history_alarm TO aeris_retention;
    GRANT SELECT ON background_job TO aeris_app;
END $$;
