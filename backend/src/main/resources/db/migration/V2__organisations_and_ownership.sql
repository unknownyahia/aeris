-- Who belongs where, who owns what, and who may look.
--
-- The rule in one sentence: access follows the asset, authorship stays on the record.
-- Drones and parts have an owner. Every other record is visible through its drone or part,
-- so nothing breaks when a part is sold, and each record still says which organisation wrote it.

CREATE TABLE organisation (
    id uuid PRIMARY KEY,
    name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
    kind varchar(16) NOT NULL CHECK (kind IN ('OPERATOR', 'REPAIR_SHOP', 'MANUFACTURER', 'RECYCLER', 'AUTHORITY')),
    country_code char(2) NOT NULL CHECK (country_code ~ '^[A-Z]{2}$'),
    status varchar(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'CLOSED')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- A person is an account at the sign-in service. AERIS stores no password.
CREATE TABLE person (
    id uuid PRIMARY KEY,
    issuer text NOT NULL,
    subject text NOT NULL,
    display_name varchar(160) NOT NULL CHECK (btrim(display_name) <> ''),
    email varchar(254),
    status varchar(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED')),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (issuer, subject)
);

CREATE TABLE membership (
    id uuid PRIMARY KEY,
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    person_id uuid NOT NULL REFERENCES person (id),
    role varchar(16) NOT NULL CHECK (role IN ('OWNER', 'FLEET_MANAGER', 'TECHNICIAN', 'ASSESSOR', 'AUDITOR')),
    granted_by uuid REFERENCES person (id),
    granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    ended_at timestamptz,
    ended_by uuid REFERENCES person (id),
    CHECK (ended_at IS NULL OR ended_at >= granted_at),
    CHECK (ended_by IS NULL OR ended_at IS NOT NULL)
);
CREATE UNIQUE INDEX uq_membership_active ON membership (organisation_id, person_id) WHERE ended_at IS NULL;
CREATE INDEX ix_membership_person ON membership (person_id) WHERE ended_at IS NULL;

CREATE TABLE invitation (
    id uuid PRIMARY KEY,
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    email varchar(254) NOT NULL,
    role varchar(16) NOT NULL CHECK (role IN ('OWNER', 'FLEET_MANAGER', 'TECHNICIAN', 'ASSESSOR', 'AUDITOR')),
    token_sha256 char(64) NOT NULL UNIQUE CHECK (token_sha256 ~ '^[0-9a-f]{64}$'),
    invited_by uuid NOT NULL REFERENCES person (id),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz NOT NULL,
    accepted_by uuid REFERENCES person (id),
    accepted_at timestamptz,
    CHECK (expires_at > created_at),
    CHECK ((accepted_by IS NULL) = (accepted_at IS NULL))
);

CREATE TABLE fleet (
    id uuid PRIMARY KEY,
    organisation_id uuid NOT NULL REFERENCES organisation (id),
    code varchar(64) NOT NULL CHECK (code ~ '^[A-Z0-9][A-Z0-9._-]{0,63}$'),
    name varchar(160) NOT NULL CHECK (btrim(name) <> ''),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    UNIQUE (organisation_id, code),
    UNIQUE (id, organisation_id)
);

ALTER TABLE drone ADD COLUMN fleet_id uuid REFERENCES fleet (id);
CREATE INDEX ix_drone_fleet ON drone (fleet_id);

-- Limits a person to some fleets. No row here means "all fleets of the organisation".
CREATE TABLE membership_fleet (
    membership_id uuid NOT NULL REFERENCES membership (id),
    fleet_id uuid NOT NULL REFERENCES fleet (id),
    PRIMARY KEY (membership_id, fleet_id)
);

-- Ownership over time. A sale closes one row and opens the next; nothing is overwritten.
CREATE TABLE drone_custody (
    id uuid PRIMARY KEY,
    drone_id uuid NOT NULL REFERENCES drone (id),
    owner_organisation_id uuid NOT NULL REFERENCES organisation (id),
    valid_from timestamptz NOT NULL,
    valid_to timestamptz,
    valid_range tstzrange GENERATED ALWAYS AS (tstzrange(valid_from, valid_to, '[)')) STORED,
    reason text,
    recorded_by uuid REFERENCES person (id),
    CHECK (valid_to IS NULL OR valid_to > valid_from),
    CONSTRAINT ex_drone_custody_overlap EXCLUDE USING gist (drone_id WITH =, valid_range WITH &&)
);
CREATE INDEX ix_drone_custody_owner ON drone_custody (owner_organisation_id, drone_id);

-- The owner has the title. The holder has the part in hand, for example a repair shop.
CREATE TABLE part_custody (
    id uuid PRIMARY KEY,
    component_instance_id uuid NOT NULL REFERENCES component_instance (id),
    owner_organisation_id uuid NOT NULL REFERENCES organisation (id),
    holder_organisation_id uuid NOT NULL REFERENCES organisation (id),
    valid_from timestamptz NOT NULL,
    valid_to timestamptz,
    valid_range tstzrange GENERATED ALWAYS AS (tstzrange(valid_from, valid_to, '[)')) STORED,
    reason text,
    recorded_by uuid REFERENCES person (id),
    CHECK (valid_to IS NULL OR valid_to > valid_from),
    CONSTRAINT ex_part_custody_overlap EXCLUDE USING gist (component_instance_id WITH =, valid_range WITH &&)
);
CREATE INDEX ix_part_custody_owner ON part_custody (owner_organisation_id, component_instance_id);
CREATE INDEX ix_part_custody_holder ON part_custody (holder_organisation_id, component_instance_id);

-- Permission for another organisation, always with an end date.
CREATE TABLE access_grant (
    id uuid PRIMARY KEY,
    grantor_organisation_id uuid NOT NULL REFERENCES organisation (id),
    grantee_organisation_id uuid NOT NULL REFERENCES organisation (id),
    drone_id uuid REFERENCES drone (id),
    component_instance_id uuid REFERENCES component_instance (id),
    can_add_evidence boolean NOT NULL DEFAULT false,
    can_change_parts boolean NOT NULL DEFAULT false,
    purpose text NOT NULL CHECK (btrim(purpose) <> ''),
    valid_from timestamptz NOT NULL DEFAULT clock_timestamp(),
    valid_to timestamptz NOT NULL,
    granted_by uuid NOT NULL REFERENCES person (id),
    revoked_at timestamptz,
    revoked_by uuid REFERENCES person (id),
    CHECK (revoked_by IS NULL OR revoked_at IS NOT NULL),
    CHECK (grantor_organisation_id <> grantee_organisation_id),
    CHECK (num_nonnulls(drone_id, component_instance_id) = 1),
    CHECK (valid_to > valid_from AND valid_to <= valid_from + interval '366 days')
);
CREATE INDEX ix_access_grant_grantee ON access_grant (grantee_organisation_id) WHERE revoked_at IS NULL;

-- An organisation must never lose its last owner.
CREATE FUNCTION keep_one_owner() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF OLD.role = 'OWNER' AND OLD.ended_at IS NULL
       AND EXISTS (SELECT 1 FROM organisation o WHERE o.id = OLD.organisation_id AND o.status = 'ACTIVE')
       AND NOT EXISTS (SELECT 1 FROM membership m WHERE m.organisation_id = OLD.organisation_id AND m.role = 'OWNER' AND m.ended_at IS NULL) THEN
        RAISE EXCEPTION 'An active organisation needs at least one owner' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER membership_keep_one_owner AFTER UPDATE OR DELETE ON membership
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION keep_one_owner();

-- ---------------------------------------------------------------------------------------------
-- Who is asking? The backend sets both values at the start of every transaction:
--   SELECT set_config('app.organisation_id', '<uuid>', true), set_config('app.person_id', '<uuid>', true);
-- When they are missing, every rule below answers "nothing". That is on purpose.
CREATE FUNCTION app_organisation() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE AS
    $$ SELECT nullif(current_setting('app.organisation_id', true), '')::uuid $$;
CREATE FUNCTION app_person() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE AS
    $$ SELECT nullif(current_setting('app.person_id', true), '')::uuid $$;

-- The role of this person in this organisation, or nothing.
CREATE FUNCTION my_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT role FROM membership WHERE organisation_id = app_organisation() AND person_id = app_person() AND ended_at IS NULL
$$;
-- The fleets this person is limited to. No rows means no limit.
CREATE FUNCTION my_fleet_limit() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT f.fleet_id FROM membership m JOIN membership_fleet f ON f.membership_id = m.id
     WHERE m.organisation_id = app_organisation() AND m.person_id = app_person() AND m.ended_at IS NULL
$$;
CREATE FUNCTION my_drones() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.drone_id FROM drone_custody c JOIN drone d ON d.id = c.drone_id
     WHERE c.owner_organisation_id = app_organisation() AND c.valid_to IS NULL
       AND (NOT EXISTS (SELECT 1 FROM my_fleet_limit()) OR d.fleet_id IN (SELECT my_fleet_limit()))
    UNION
    SELECT drone_id FROM access_grant
     WHERE grantee_organisation_id = app_organisation() AND drone_id IS NOT NULL
       AND revoked_at IS NULL AND now() >= valid_from AND now() < valid_to
$$;
CREATE FUNCTION my_changeable_drones() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.drone_id FROM drone_custody c JOIN drone d ON d.id = c.drone_id
     WHERE c.owner_organisation_id = app_organisation() AND c.valid_to IS NULL
       AND (NOT EXISTS (SELECT 1 FROM my_fleet_limit()) OR d.fleet_id IN (SELECT my_fleet_limit()))
    UNION
    SELECT drone_id FROM access_grant
     WHERE grantee_organisation_id = app_organisation() AND drone_id IS NOT NULL AND can_change_parts
       AND revoked_at IS NULL AND now() >= valid_from AND now() < valid_to
$$;
-- Parts the organisation owns or holds. A person limited to some fleets sees loose parts and the parts in those fleets.
CREATE FUNCTION my_own_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT c.component_instance_id FROM part_custody c
     WHERE (c.owner_organisation_id = app_organisation() OR c.holder_organisation_id = app_organisation()) AND c.valid_to IS NULL
       AND (NOT EXISTS (SELECT 1 FROM my_fleet_limit())
            OR NOT EXISTS (SELECT 1 FROM component_installation i WHERE i.component_instance_id = c.component_instance_id AND i.valid_to IS NULL AND i.drone_id NOT IN (SELECT my_drones())))
$$;
CREATE FUNCTION my_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT my_own_parts()
    UNION
    SELECT component_instance_id FROM access_grant
     WHERE grantee_organisation_id = app_organisation() AND component_instance_id IS NOT NULL
       AND revoked_at IS NULL AND now() >= valid_from AND now() < valid_to
$$;
CREATE FUNCTION my_testable_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT my_own_parts()
    UNION
    SELECT component_instance_id FROM access_grant
     WHERE grantee_organisation_id = app_organisation() AND component_instance_id IS NOT NULL AND can_add_evidence
       AND revoked_at IS NULL AND now() >= valid_from AND now() < valid_to
$$;
-- A former owner keeps the records of its own time, because operators must be able to show them later.
-- The lists come first in every rule and run once per question. The two "was_my" checks run only for former assets.
CREATE FUNCTION former_drones() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ SELECT drone_id FROM drone_custody WHERE owner_organisation_id = app_organisation() AND valid_to IS NOT NULL $$;
CREATE FUNCTION former_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT component_instance_id FROM part_custody WHERE owner_organisation_id = app_organisation() AND valid_to IS NOT NULL
    UNION
    SELECT component_instance_id FROM part_custody WHERE holder_organisation_id = app_organisation() AND valid_to IS NOT NULL
$$;
CREATE FUNCTION was_my_drone(d uuid, at timestamptz) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ SELECT EXISTS (SELECT 1 FROM drone_custody c WHERE c.drone_id = d AND c.owner_organisation_id = app_organisation() AND c.valid_range @> at) $$;
CREATE FUNCTION was_my_part(p uuid, at timestamptz) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ SELECT EXISTS (SELECT 1 FROM part_custody c WHERE c.component_instance_id = p AND app_organisation() IN (c.owner_organisation_id, c.holder_organisation_id) AND c.valid_range @> at) $$;
-- The name and serial number of a part stay readable for everyone who ever had it in a drone or in hand.
CREATE FUNCTION known_parts() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT component_instance_id FROM part_custody WHERE owner_organisation_id = app_organisation()
    UNION
    SELECT component_instance_id FROM part_custody WHERE holder_organisation_id = app_organisation()
    UNION
    SELECT i.component_instance_id FROM drone_custody c JOIN component_installation i ON i.drone_id = c.drone_id AND i.valid_range && c.valid_range
     WHERE c.owner_organisation_id = app_organisation()
$$;
CREATE FUNCTION my_organisations() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ SELECT organisation_id FROM membership WHERE person_id = app_person() AND ended_at IS NULL $$;

-- ---------------------------------------------------------------------------------------------
-- The row rules. They bind every database user except the table owner, so the backend must not be the owner.
ALTER TABLE organisation ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON organisation FOR SELECT USING (id = app_organisation() OR id IN (SELECT my_organisations())
    OR id IN (SELECT grantee_organisation_id FROM access_grant) OR id IN (SELECT grantor_organisation_id FROM access_grant));
CREATE POLICY change ON organisation FOR UPDATE USING (id = app_organisation() AND my_role() = 'OWNER');

ALTER TABLE person ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON person FOR SELECT USING (id = app_person() OR id IN (SELECT person_id FROM membership WHERE organisation_id = app_organisation()));
CREATE POLICY change ON person FOR UPDATE USING (id = app_person());

ALTER TABLE membership ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON membership FOR SELECT USING (organisation_id = app_organisation() OR person_id = app_person());
-- Only an owner changes who belongs to the organisation. This holds even if the backend forgets to ask.
CREATE POLICY add ON membership FOR INSERT WITH CHECK (organisation_id = app_organisation() AND my_role() = 'OWNER');
CREATE POLICY change ON membership FOR UPDATE USING (organisation_id = app_organisation() AND my_role() = 'OWNER');
ALTER TABLE invitation ENABLE ROW LEVEL SECURITY;
CREATE POLICY owner_only ON invitation USING (organisation_id = app_organisation() AND my_role() = 'OWNER');
ALTER TABLE fleet ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON fleet FOR SELECT USING (organisation_id = app_organisation());
CREATE POLICY add ON fleet FOR INSERT WITH CHECK (organisation_id = app_organisation() AND my_role() IN ('OWNER', 'FLEET_MANAGER'));
CREATE POLICY change ON fleet FOR UPDATE USING (organisation_id = app_organisation() AND my_role() IN ('OWNER', 'FLEET_MANAGER'));
ALTER TABLE membership_fleet ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON membership_fleet FOR SELECT USING (membership_id IN (SELECT id FROM membership WHERE organisation_id = app_organisation()));
CREATE POLICY add ON membership_fleet FOR INSERT WITH CHECK (my_role() = 'OWNER' AND membership_id IN (SELECT id FROM membership WHERE organisation_id = app_organisation())
    AND fleet_id IN (SELECT id FROM fleet WHERE organisation_id = app_organisation()));
CREATE POLICY remove ON membership_fleet FOR DELETE USING (my_role() = 'OWNER' AND membership_id IN (SELECT id FROM membership WHERE organisation_id = app_organisation()));

-- No INSERT rule on the two custody tables: new rows come only from the functions at the end of this file.
ALTER TABLE drone_custody ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON drone_custody FOR SELECT USING (owner_organisation_id = app_organisation());
CREATE POLICY change ON drone_custody FOR UPDATE USING (owner_organisation_id = app_organisation());
ALTER TABLE part_custody ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON part_custody FOR SELECT USING (app_organisation() IN (owner_organisation_id, holder_organisation_id));
CREATE POLICY change ON part_custody FOR UPDATE USING (owner_organisation_id = app_organisation());

ALTER TABLE access_grant ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON access_grant FOR SELECT USING (app_organisation() IN (grantor_organisation_id, grantee_organisation_id));
CREATE POLICY add ON access_grant FOR INSERT WITH CHECK (grantor_organisation_id = app_organisation() AND my_role() IN ('OWNER', 'FLEET_MANAGER')
    AND (drone_id IS NULL OR drone_id IN (SELECT drone_id FROM drone_custody WHERE owner_organisation_id = app_organisation() AND valid_to IS NULL))
    AND (component_instance_id IS NULL OR component_instance_id IN (SELECT component_instance_id FROM part_custody WHERE owner_organisation_id = app_organisation() AND valid_to IS NULL)));
CREATE POLICY change ON access_grant FOR UPDATE USING (grantor_organisation_id = app_organisation() AND my_role() IN ('OWNER', 'FLEET_MANAGER'));

ALTER TABLE drone ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON drone FOR SELECT USING (id IN (SELECT my_drones()) OR id IN (SELECT former_drones()));
CREATE POLICY change ON drone FOR UPDATE USING (id IN (SELECT my_changeable_drones()));
CREATE POLICY add ON drone FOR INSERT WITH CHECK (app_organisation() IS NOT NULL);
ALTER TABLE component_instance ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON component_instance FOR SELECT USING (id IN (SELECT my_parts()) OR id IN (SELECT known_parts()));
CREATE POLICY change ON component_instance FOR UPDATE USING (id IN (SELECT my_testable_parts()));
CREATE POLICY add ON component_instance FOR INSERT WITH CHECK (app_organisation() IS NOT NULL);

-- Everything that hangs under a drone follows the drone.
DO $$
DECLARE r record;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('component_installation', 'valid_from'), ('lifecycle_event', 'effective_at')) AS t (name, happened)
    LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.name);
        EXECUTE format('CREATE POLICY see ON %I FOR SELECT USING (drone_id IN (SELECT my_drones()) OR (drone_id IN (SELECT former_drones()) AND was_my_drone(drone_id, %I)))', r.name, r.happened);
        EXECUTE format('CREATE POLICY add ON %I FOR INSERT WITH CHECK (drone_id IN (SELECT my_changeable_drones()))', r.name);
        EXECUTE format('CREATE POLICY change ON %I FOR UPDATE USING (drone_id IN (SELECT my_changeable_drones()))', r.name);
    END LOOP;
    FOR r IN SELECT * FROM (VALUES ('replacement_event'), ('removal_event'), ('maintenance_event')) AS t (name) LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.name);
        EXECUTE format('CREATE POLICY see ON %I FOR SELECT USING (EXISTS (SELECT 1 FROM lifecycle_event e WHERE e.id = lifecycle_event_id))', r.name);
        EXECUTE format('CREATE POLICY add ON %I FOR INSERT WITH CHECK (drone_id IN (SELECT my_changeable_drones()))', r.name);
    END LOOP;
END $$;

-- ---------------------------------------------------------------------------------------------
-- Ownership changes only through these functions, so two owners can never overlap by accident.
-- A new drone or part belongs to the organisation that registers it. The database writes this row itself.
CREATE FUNCTION own_new_drone() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF app_organisation() IS NOT NULL THEN
        INSERT INTO drone_custody (id, drone_id, owner_organisation_id, valid_from, reason, recorded_by)
        VALUES (gen_random_uuid(), NEW.id, app_organisation(), NEW.created_at, 'registered', app_person());
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER own_new_drone AFTER INSERT ON drone FOR EACH ROW EXECUTE FUNCTION own_new_drone();
CREATE FUNCTION own_new_part() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF app_organisation() IS NOT NULL THEN
        INSERT INTO part_custody (id, component_instance_id, owner_organisation_id, holder_organisation_id, valid_from, reason, recorded_by)
        VALUES (gen_random_uuid(), NEW.id, app_organisation(), app_organisation(), NEW.created_at, 'registered', app_person());
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER own_new_part AFTER INSERT ON component_instance FOR EACH ROW EXECUTE FUNCTION own_new_part();
-- For records that were loaded without an organisation, such as demo data. Run by the administrator, never by the backend.
CREATE FUNCTION give_unowned_assets_to(o uuid) RETURNS integer LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE n integer; m integer;
BEGIN
    INSERT INTO drone_custody (id, drone_id, owner_organisation_id, valid_from, reason)
    SELECT gen_random_uuid(), d.id, o, d.created_at, 'loaded without an owner' FROM drone d WHERE NOT EXISTS (SELECT 1 FROM drone_custody c WHERE c.drone_id = d.id);
    GET DIAGNOSTICS n = ROW_COUNT;
    INSERT INTO part_custody (id, component_instance_id, owner_organisation_id, holder_organisation_id, valid_from, reason)
    SELECT gen_random_uuid(), p.id, o, o, p.created_at, 'loaded without an owner' FROM component_instance p WHERE NOT EXISTS (SELECT 1 FROM part_custody c WHERE c.component_instance_id = p.id);
    GET DIAGNOSTICS m = ROW_COUNT;
    RETURN n + m;
END $$;
-- A drone can only join a fleet of its own owner.
CREATE FUNCTION check_drone_fleet() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE owner uuid;
BEGIN
    IF NEW.fleet_id IS NULL THEN RETURN NEW; END IF;
    SELECT owner_organisation_id INTO owner FROM drone_custody WHERE drone_id = NEW.id AND valid_to IS NULL;
    IF NOT EXISTS (SELECT 1 FROM fleet f WHERE f.id = NEW.fleet_id AND f.organisation_id = coalesce(owner, app_organisation())) THEN
        RAISE EXCEPTION 'This fleet belongs to another organisation' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER drone_fleet_check BEFORE INSERT OR UPDATE OF fleet_id ON drone FOR EACH ROW EXECUTE FUNCTION check_drone_fleet();
-- Sell a part (new owner) or hand it to a shop (new holder). Only the owner may do this.
CREATE FUNCTION transfer_part(new_id uuid, p uuid, new_owner uuid, new_holder uuid, at timestamptz, why text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE cur part_custody;
BEGIN
    SELECT * INTO cur FROM part_custody WHERE component_instance_id = p AND valid_to IS NULL FOR UPDATE;
    IF cur.owner_organisation_id IS DISTINCT FROM app_organisation() THEN RAISE EXCEPTION 'Only the owner can transfer a part' USING ERRCODE = 'insufficient_privilege'; END IF;
    IF new_owner <> cur.owner_organisation_id AND EXISTS (SELECT 1 FROM component_installation i WHERE i.component_instance_id = p AND i.valid_to IS NULL) THEN
        RAISE EXCEPTION 'Remove the part from its drone before you sell it' USING ERRCODE = 'check_violation';
    END IF;
    UPDATE part_custody SET valid_to = at WHERE id = cur.id;
    INSERT INTO part_custody (id, component_instance_id, owner_organisation_id, holder_organisation_id, valid_from, reason, recorded_by)
    VALUES (new_id, p, new_owner, new_holder, at, why, app_person());
END $$;
-- Sell a drone together with the parts that are in it.
CREATE FUNCTION transfer_drone(d uuid, new_owner uuid, at timestamptz, why text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE cur drone_custody; part uuid;
BEGIN
    SELECT * INTO cur FROM drone_custody WHERE drone_id = d AND valid_to IS NULL FOR UPDATE;
    IF cur.owner_organisation_id IS DISTINCT FROM app_organisation() THEN RAISE EXCEPTION 'Only the owner can transfer a drone' USING ERRCODE = 'insufficient_privilege'; END IF;
    UPDATE drone SET fleet_id = NULL WHERE id = d AND fleet_id IS NOT NULL;
    UPDATE drone_custody SET valid_to = at WHERE id = cur.id;
    INSERT INTO drone_custody (id, drone_id, owner_organisation_id, valid_from, reason, recorded_by) VALUES (gen_random_uuid(), d, new_owner, at, why, app_person());
    FOR part IN SELECT i.component_instance_id FROM component_installation i JOIN part_custody c ON c.component_instance_id = i.component_instance_id AND c.valid_to IS NULL
                 WHERE i.drone_id = d AND i.valid_to IS NULL AND c.owner_organisation_id = cur.owner_organisation_id LOOP
        UPDATE part_custody SET valid_to = at WHERE component_instance_id = part AND valid_to IS NULL;
        INSERT INTO part_custody (id, component_instance_id, owner_organisation_id, holder_organisation_id, valid_from, reason, recorded_by)
        VALUES (gen_random_uuid(), part, new_owner, new_owner, at, why, app_person());
    END LOOP;
END $$;

-- ---------------------------------------------------------------------------------------------
-- The three steps that happen before a person belongs anywhere.

-- First visit or a later one: finds the person behind an account, or creates it. Name and e-mail follow the sign-in service.
CREATE FUNCTION sign_in_person(new_id uuid, account_issuer text, account_subject text, full_name text, mail text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE p person;
BEGIN
    SELECT * INTO p FROM person WHERE issuer = account_issuer AND subject = account_subject;
    IF p.id IS NULL THEN
        INSERT INTO person (id, issuer, subject, display_name, email) VALUES (new_id, account_issuer, account_subject, full_name, mail)
        ON CONFLICT (issuer, subject) DO NOTHING;
        SELECT * INTO p FROM person WHERE issuer = account_issuer AND subject = account_subject;
    ELSIF (p.display_name, p.email) IS DISTINCT FROM (full_name, mail) THEN
        UPDATE person SET display_name = full_name, email = mail WHERE id = p.id;
    END IF;
    IF p.status <> 'ACTIVE' THEN RAISE EXCEPTION 'This account is disabled' USING ERRCODE = 'insufficient_privilege'; END IF;
    RETURN p.id;
END $$;

-- Whoever creates an organisation becomes its first owner.
CREATE FUNCTION create_organisation(new_id uuid, title text, sort text, country text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF app_person() IS NULL THEN RAISE EXCEPTION 'No person in this transaction' USING ERRCODE = 'insufficient_privilege'; END IF;
    INSERT INTO organisation (id, name, kind, country_code) VALUES (new_id, title, sort, country);
    INSERT INTO membership (id, organisation_id, person_id, role) VALUES (gen_random_uuid(), new_id, app_person(), 'OWNER');
    RETURN new_id;
END $$;

-- An invitation works once and only for a few days. The answer is the same for a wrong, a used and an old one.
CREATE FUNCTION accept_invitation(secret_sha256 text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i invitation;
BEGIN
    IF app_person() IS NULL THEN RAISE EXCEPTION 'No person in this transaction' USING ERRCODE = 'insufficient_privilege'; END IF;
    SELECT * INTO i FROM invitation WHERE token_sha256 = secret_sha256 AND accepted_at IS NULL AND expires_at > clock_timestamp() FOR UPDATE;
    IF i.id IS NULL THEN RAISE EXCEPTION 'This invitation is not valid' USING ERRCODE = 'no_data_found'; END IF;
    INSERT INTO membership (id, organisation_id, person_id, role, granted_by) VALUES (gen_random_uuid(), i.organisation_id, app_person(), i.role, i.invited_by)
    ON CONFLICT DO NOTHING;
    UPDATE invitation SET accepted_by = app_person(), accepted_at = clock_timestamp() WHERE id = i.id;
    RETURN i.organisation_id;
END $$;

-- For background jobs, which have no person. They work for one organisation at a time and set it like any other transaction.
CREATE FUNCTION owner_of_drone(d uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ SELECT owner_organisation_id FROM drone_custody WHERE drone_id = d AND valid_to IS NULL $$;
CREATE FUNCTION active_organisations() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
    $$ SELECT id FROM organisation WHERE status = 'ACTIVE' ORDER BY id $$;
