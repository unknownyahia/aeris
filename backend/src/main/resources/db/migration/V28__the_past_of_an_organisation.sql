-- Batteries and drones always kept their past. The organisation around them did not: a new name, a new certificate of a test
-- device or another choice of fleets wrote over the old one. From now on, nothing that the program may change forgets what
-- was there before. A check in backend/src/test/db/rules.sql looks at every table.
CREATE TABLE setting_change (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    -- What it is about, and which one.
    about varchar(16) NOT NULL CHECK (about IN ('ORGANISATION', 'FLEET', 'DEVICE', 'DRONE_MODEL', 'PART_TYPE', 'TO_DO')),
    about_id uuid NOT NULL,
    -- NEW, or the name of the value that is different now.
    field varchar(32) NOT NULL,
    before text,
    after text,
    changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    -- Empty when AERIS did it by itself.
    changed_by uuid REFERENCES person (id)
);
CREATE INDEX ix_setting_change_organisation ON setting_change (organisation_id, changed_at DESC);
CREATE INDEX ix_setting_change_about ON setting_change (about_id);
CREATE TRIGGER setting_change_keeps_history BEFORE UPDATE OR DELETE ON setting_change FOR EACH ROW EXECUTE FUNCTION refuse_history_change();
ALTER TABLE setting_change ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON setting_change FOR SELECT USING (organisation_id = (SELECT app_organisation()));

-- keep_changes('FLEET', 'name', ...): one line for something new, and one for each of these values that is different.
CREATE FUNCTION keep_changes() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    now_is CONSTANT jsonb := to_jsonb(NEW);
    owner CONSTANT uuid := coalesce(now_is ->> 'organisation_id', now_is ->> 'id');
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO setting_change (organisation_id, about, about_id, field, changed_at, changed_by) VALUES (owner, TG_ARGV[0], NEW.id, 'NEW', NEW.created_at, app_person());
    ELSE
        INSERT INTO setting_change (organisation_id, about, about_id, field, before, after, changed_by)
        SELECT owner, TG_ARGV[0], NEW.id, upper(f), to_jsonb(OLD) ->> f, now_is ->> f, app_person()
          FROM unnest(TG_ARGV[1:]) AS f WHERE to_jsonb(OLD) -> f IS DISTINCT FROM now_is -> f;
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER keep_changes AFTER UPDATE ON organisation FOR EACH ROW EXECUTE FUNCTION keep_changes('ORGANISATION', 'name', 'partner_code');
CREATE TRIGGER keep_changes AFTER INSERT OR UPDATE ON fleet FOR EACH ROW EXECUTE FUNCTION keep_changes('FLEET', 'name');
CREATE TRIGGER keep_changes AFTER INSERT OR UPDATE ON evidence_source FOR EACH ROW EXECUTE FUNCTION keep_changes('DEVICE', 'calibration_reference', 'calibrated_until', 'active');
CREATE TRIGGER keep_changes AFTER INSERT OR UPDATE ON product_model FOR EACH ROW WHEN (NEW.organisation_id IS NOT NULL) EXECUTE FUNCTION keep_changes('DRONE_MODEL', 'maker', 'name');
-- A battery model keeps its past as a whole, with the source of every value (battery_model_history).
CREATE TRIGGER keep_changes AFTER UPDATE ON component_type FOR EACH ROW WHEN (NEW.organisation_id IS NOT NULL AND NEW.category <> 'BATTERY')
    EXECUTE FUNCTION keep_changes('PART_TYPE', 'type_code', 'name', 'manufacturer', 'manufacturer_part_number');
CREATE TRIGGER keep_changes AFTER UPDATE ON work_item FOR EACH ROW WHEN (NEW.assigned_to IS DISTINCT FROM OLD.assigned_to) EXECUTE FUNCTION keep_changes('TO_DO', 'assigned_to');

-- The places in a drone model come and go together, so they make one line. The first ones of a new model are no change.
CREATE FUNCTION keep_places() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    INSERT INTO setting_change (organisation_id, about, about_id, field, before, after, changed_by)
    SELECT m.organisation_id, 'DRONE_MODEL', m.id, 'PLACES', CASE TG_OP WHEN 'DELETE' THEN c.names END, CASE TG_OP WHEN 'INSERT' THEN c.names END, app_person()
      FROM (SELECT x.product_model_id AS model, string_agg(x.display_name, '; ' ORDER BY x.position) AS names, array_agg(x.slot_code) AS codes FROM changed x GROUP BY 1) c
      JOIN product_model m ON m.id = c.model
     WHERE m.organisation_id IS NOT NULL AND EXISTS (SELECT 1 FROM product_slot_definition s WHERE s.product_model_id = m.id AND s.slot_code <> ALL (c.codes));
    RETURN NULL;
END $$;
CREATE TRIGGER keep_new_places AFTER INSERT ON product_slot_definition REFERENCING NEW TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION keep_places();
CREATE TRIGGER keep_old_places AFTER DELETE ON product_slot_definition REFERENCING OLD TABLE AS changed FOR EACH STATEMENT EXECUTE FUNCTION keep_places();

-- Another role or other fleets: the old membership ends and a new one takes its place. So AERIS always knows who could see
-- what, and when. Before, only the role was kept this way, and other fleets took the place of the old ones.
ALTER TABLE membership ADD COLUMN follows uuid UNIQUE REFERENCES membership (id);
UPDATE membership m SET follows = o.id FROM membership o
 WHERE o.organisation_id = m.organisation_id AND o.person_id = m.person_id AND o.ended_at BETWEEN m.granted_at - interval '1 second' AND m.granted_at;
DROP FUNCTION change_role(uuid, uuid, text);
CREATE FUNCTION change_member(member uuid, new_id uuid, new_role text, new_fleets uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE m membership;
BEGIN
    IF my_role() IS DISTINCT FROM 'OWNER' THEN RAISE EXCEPTION 'Only an owner changes people' USING ERRCODE = 'insufficient_privilege'; END IF;
    SELECT * INTO m FROM membership WHERE id = member AND organisation_id = app_organisation() AND ended_at IS NULL FOR UPDATE;
    IF m.id IS NULL THEN RAISE EXCEPTION 'No such member' USING ERRCODE = 'no_data_found'; END IF;
    UPDATE membership SET ended_at = clock_timestamp(), ended_by = app_person() WHERE id = member;
    INSERT INTO membership (id, organisation_id, person_id, role, granted_by, follows) VALUES (new_id, m.organisation_id, m.person_id, new_role, app_person(), member);
    INSERT INTO membership_fleet (membership_id, fleet_id) SELECT new_id, f.id FROM fleet f WHERE f.organisation_id = m.organisation_id AND f.id = ANY (new_fleets);
END $$;
CREATE TRIGGER membership_fleet_keeps_history BEFORE UPDATE OR DELETE ON membership_fleet FOR EACH ROW EXECUTE FUNCTION refuse_history_change();

DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    GRANT SELECT ON setting_change TO aeris_app;
    -- The program could change more than it does. From now on, its rights name every single value, and rules.sql says for each
    -- of them who keeps what was there before.
    REVOKE INSERT, DELETE ON membership_fleet FROM aeris_app;
    REVOKE INSERT ON membership FROM aeris_app;
    REVOKE UPDATE ON access_grant, component_installation, component_instance, component_type, drone, fleet, import_batch, invitation, membership,
        organisation, part_identifier, part_label, person, test_protocol, work_item FROM aeris_app;
    GRANT UPDATE (revoked_at, revoked_by) ON access_grant TO aeris_app;
    GRANT UPDATE (valid_to, removed_lifecycle_version) ON component_installation TO aeris_app;
    GRANT UPDATE (public_code, version) ON component_instance TO aeris_app;
    GRANT UPDATE (type_code, name, manufacturer, manufacturer_part_number, version) ON component_type TO aeris_app;
    GRANT UPDATE (public_code, serial_number, fleet_id, status, lifecycle_version) ON drone TO aeris_app;
    GRANT UPDATE (name) ON fleet TO aeris_app;
    GRANT UPDATE (status, rows_read, rows_added, rows_already_known, rows_refused, finished_at, finished_by, taken_back_at, taken_back_by, taken_back_reason) ON import_batch TO aeris_app;
    GRANT UPDATE (expires_at) ON invitation TO aeris_app;
    GRANT UPDATE (ended_at, ended_by) ON membership TO aeris_app;
    GRANT UPDATE (name, partner_code) ON organisation TO aeris_app;
    GRANT UPDATE (status, note) ON part_identifier TO aeris_app;
    GRANT UPDATE (voided_at, voided_by, void_reason) ON part_label TO aeris_app;
    GRANT UPDATE (assigned_to, about, due_on, status, closed_at, closed_by, closed_note) ON work_item TO aeris_app;
    REVOKE EXECUTE ON FUNCTION change_member(uuid, uuid, text, uuid[]) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION change_member(uuid, uuid, text, uuid[]) TO aeris_app;
END $$;
