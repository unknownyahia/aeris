-- Tries to break every rule of the proposed database. Run on an empty database after all migrations and the demo data.
-- Prints one line per check. Any failure stops the run.
\set QUIET on
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
SET client_min_messages = warning;
CREATE SCHEMA t; CREATE SEQUENCE t.n;
CREATE FUNCTION t.ok(good boolean, name text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN
    IF good IS NOT TRUE THEN RAISE EXCEPTION 'NOT OK: %', name; END IF; RETURN 'ok ' || nextval('t.n') || ' - ' || name; END $$;
CREATE FUNCTION t.refused(statement text, why text, name text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN
    BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN
        IF SQLERRM ILIKE '%' || why || '%' THEN RETURN 'ok ' || nextval('t.n') || ' - ' || name; END IF;
        RAISE EXCEPTION 'NOT OK: % (refused for another reason: %)', name, SQLERRM; END;
    RAISE EXCEPTION 'NOT OK: % (it was allowed)', name; END $$;
-- Start a transaction step as one person of one organisation, with the rights of the backend.
CREATE FUNCTION t.act(org text, who text) RETURNS void LANGUAGE sql AS $$ SELECT set_config('app.organisation_id', org, true), set_config('app.person_id', who, true) $$;
GRANT USAGE ON SCHEMA t TO aeris_app; GRANT ALL ON ALL SEQUENCES IN SCHEMA t TO aeris_app; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO aeris_app;

\set A 'a0000000-0000-7000-8000-000000000001'
\set B 'b0000000-0000-7000-8000-000000000001'
\set C 'c0000000-0000-7000-8000-000000000001'
\set ann 'a0000000-0000-7000-8000-0000000000aa'
\set bob 'b0000000-0000-7000-8000-0000000000bb'
\set cat 'c0000000-0000-7000-8000-0000000000cc'
\set drone 'd0000000-0000-7000-8000-000000000001'
\set bat 'e0000000-0000-7000-8000-000000000001'
\set bat2 'e0000000-0000-7000-8000-000000000002'
\set btype '0199b3d1-0000-7000-8000-000000000101'
\set mtype '0199b3d1-0000-7000-8000-000000000102'
\set hash '''0000000000000000000000000000000000000000000000000000000000000000'''

INSERT INTO organisation (id, name, kind, country_code) VALUES (:'A', 'Operator A', 'OPERATOR', 'QA'), (:'B', 'Repair shop B', 'REPAIR_SHOP', 'QA'), (:'C', 'Stranger C', 'OPERATOR', 'QA');
INSERT INTO person (id, issuer, subject, display_name) VALUES (:'ann', 'test', 'ann', 'Ann'), (:'bob', 'test', 'bob', 'Bob'), (:'cat', 'test', 'cat', 'Cat');
INSERT INTO membership (id, organisation_id, person_id, role) VALUES (gen_random_uuid(), :'A', :'ann', 'OWNER'), (gen_random_uuid(), :'B', :'bob', 'OWNER'), (gen_random_uuid(), :'C', :'cat', 'OWNER');
INSERT INTO test_protocol (code, version, title, body) VALUES ('CAP-TEST', '0.1', 'Capacity test, draft', '{}') ON CONFLICT DO NOTHING;

-- 0. Before a person belongs anywhere
BEGIN; SET LOCAL ROLE aeris_app;
SELECT sign_in_person('0b000000-0000-7000-8000-000000000001', 'test', 'dan', 'Dan', 'dan@example.org');
SELECT t.ok(sign_in_person(gen_random_uuid(), 'test', 'dan', 'Dan B.', 'dan@example.org') = '0b000000-0000-7000-8000-000000000001', 'the same account is always the same person');
SELECT t.refused($q$SELECT create_organisation(gen_random_uuid(), 'X', 'OPERATOR', 'QA')$q$, 'No person', 'without a person, no organisation can be created');
SELECT t.act('', '0b000000-0000-7000-8000-000000000001');
SELECT create_organisation('0b000000-0000-7000-8000-000000000002', 'Dan''s fleet', 'OPERATOR', 'QA');
SELECT t.act('0b000000-0000-7000-8000-000000000002', '0b000000-0000-7000-8000-000000000001');
SELECT t.ok(my_role() = 'OWNER' AND (SELECT count(*) FROM organisation) = 1, 'whoever creates an organisation is its owner and sees only that one');
INSERT INTO invitation (id, organisation_id, email, role, token_sha256, invited_by, expires_at) VALUES (gen_random_uuid(), '0b000000-0000-7000-8000-000000000002', 'tess@example.org', 'TECHNICIAN', repeat('a', 64), '0b000000-0000-7000-8000-000000000001', now() + interval '7 days'),
    (gen_random_uuid(), '0b000000-0000-7000-8000-000000000002', 'old@example.org', 'OWNER', repeat('b', 64), '0b000000-0000-7000-8000-000000000001', clock_timestamp() + interval '1 millisecond');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT pg_sleep(0.01);
SELECT t.act('', sign_in_person('0b000000-0000-7000-8000-000000000003', 'test', 'tess', 'Tess', null)::text);
SELECT t.ok((SELECT count(*) FROM organisation) + (SELECT count(*) FROM invitation) = 0, 'a new person sees no organisation and no invitation');
SELECT t.refused($q$SELECT accept_invitation(repeat('b', 64))$q$, 'not valid', 'an old invitation is refused');
SELECT t.refused($q$SELECT accept_invitation(repeat('c', 64))$q$, 'not valid', 'a guessed invitation is refused');
SELECT t.ok(accept_invitation(repeat('a', 64)) = '0b000000-0000-7000-8000-000000000002', 'the right invitation opens the organisation');
SELECT t.refused($q$SELECT accept_invitation(repeat('a', 64))$q$, 'not valid', 'and works only once');
SELECT t.act('0b000000-0000-7000-8000-000000000002', '0b000000-0000-7000-8000-000000000003');
SELECT t.refused($q$UPDATE membership SET role = 'OWNER'$q$, 'permission denied', 'nobody writes over a role');
SELECT t.refused($q$INSERT INTO membership (id, organisation_id, person_id, role) VALUES (gen_random_uuid(), '0b000000-0000-7000-8000-000000000002', 'a0000000-0000-7000-8000-0000000000aa', 'OWNER')$q$, 'permission denied', 'a technician cannot add people');
SELECT t.refused($q$INSERT INTO fleet (id, organisation_id, code, name) VALUES (gen_random_uuid(), '0b000000-0000-7000-8000-000000000002', 'X', 'X')$q$, 'row-level security', 'a technician cannot add a fleet');
COMMIT;
UPDATE person SET status = 'DISABLED' WHERE subject = 'tess';
BEGIN; SET LOCAL ROLE aeris_app;
SELECT t.refused($q$SELECT sign_in_person(gen_random_uuid(), 'test', 'tess', 'Tess', null)$q$, 'disabled', 'a disabled account stays outside');
COMMIT;

-- 0b. One question per request, roles as rows, and requests that come twice (V8)
BEGIN; SET LOCAL ROLE aeris_app;
SELECT t.ok((SELECT count(*) FROM who_is_asking(gen_random_uuid(), 'test', 'dan', 'Dan', 'dan@example.org') w WHERE w.organisation_name = 'Dan''s fleet' AND w.role = 'OWNER') = 1, 'one question tells the person, the organisation and the role');
SELECT t.ok((SELECT count(*) FROM who_is_asking('0b000000-0000-7000-8000-00000000000a', 'test', 'new', 'New', null) w WHERE w.person_id = '0b000000-0000-7000-8000-00000000000a' AND w.organisation_id IS NULL) = 1, 'somebody without an organisation is still somebody');
SELECT t.refused($q$SELECT * FROM who_is_asking(gen_random_uuid(), 'test', 'tess', 'Tess', null)$q$, 'disabled', 'a disabled account is stopped at the first question');
COMMIT;
UPDATE person SET status = 'ACTIVE' WHERE subject = 'tess';
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act('0b000000-0000-7000-8000-000000000002', '0b000000-0000-7000-8000-000000000003');
SELECT t.refused(format('SELECT change_member(%L, gen_random_uuid(), ''OWNER'', ''{}'')', (SELECT id FROM membership WHERE person_id = '0b000000-0000-7000-8000-000000000003')), 'Only an owner', 'a technician cannot change a role');
SELECT t.refused($q$UPDATE organisation SET demo = true$q$, 'permission denied', 'the backend cannot make a demo organisation');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act('0b000000-0000-7000-8000-000000000002', '0b000000-0000-7000-8000-000000000001');
SELECT change_member((SELECT id FROM membership WHERE person_id = '0b000000-0000-7000-8000-000000000003'), '0b000000-0000-7000-8000-00000000000c', 'AUDITOR', '{}');
SELECT t.ok((SELECT count(*) FROM membership WHERE person_id = '0b000000-0000-7000-8000-000000000003') = 2 AND (SELECT role FROM membership WHERE id = '0b000000-0000-7000-8000-00000000000c') = 'AUDITOR', 'a new role is a new row, and the old one stays readable');
SELECT t.refused(format('SELECT change_member(%L, gen_random_uuid(), ''OWNER'', ''{}'')', (SELECT id FROM membership WHERE organisation_id = :'A')), 'No such member', 'nobody changes roles in another organisation');
INSERT INTO answered_request (person_id, key, operation, request_sha256) VALUES ('0b000000-0000-7000-8000-000000000001', 'key-of-dan', 'test', repeat('0', 64));
SELECT t.refused($q$INSERT INTO answered_request (person_id, key, operation, request_sha256) VALUES ('0b000000-0000-7000-8000-000000000003', 'key-of-tess', 'test', repeat('0', 64))$q$, 'row-level security', 'nobody writes answers for somebody else');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act('', '0b000000-0000-7000-8000-000000000003');
SELECT t.ok((SELECT count(*) FROM answered_request) = 0, 'answers are private to the person who asked');
COMMIT;
DELETE FROM answered_request;

-- 1. Registering
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO evidence_source (id, organisation_id, kind, name) VALUES ('f0000000-0000-7000-8000-00000000000a', :'A', 'BENCH_TESTER', 'Bench A');
INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at) VALUES (:'drone', '0199b3d1-0000-7000-8000-000000000001', 'A-1', 'A-SN-1', 'ACTIVE', 1, now() - interval '100 days');
INSERT INTO component_instance (id, public_code, component_type_id, serial_number, status, created_at) VALUES (:'bat', 'BAT-A', :'btype', 'S-1', 'AVAILABLE', now() - interval '100 days'), (:'bat2', 'BAT-A2', :'btype', 'S-2', 'AVAILABLE', now() - interval '100 days');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.ok((SELECT count(*) FROM drone) = 1 AND (SELECT count(*) FROM component_instance) = 2, 'the operator sees its own drone and batteries');
SELECT t.ok((SELECT count(*) FROM part_custody WHERE owner_organisation_id = :'A') = 2, 'a new part belongs to whoever registers it, without extra code');
SELECT t.refused(format('SELECT give_unowned_assets_to(%L)', :'A'), 'permission denied', 'the backend cannot hand out ownership');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT count(*) FROM drone) + (SELECT count(*) FROM component_instance) + (SELECT count(*) FROM drone_custody) + (SELECT count(*) FROM person WHERE id <> :'cat') = 0, 'a stranger sees nothing');
SELECT t.refused(format('INSERT INTO component_installation (id, drone_id, component_instance_id, slot_code, valid_from, installed_lifecycle_version) VALUES (gen_random_uuid(), %L, %L, ''BATTERY_PRIMARY'', now(), 2)', :'drone', :'bat'), 'row-level security', 'a stranger cannot install a part in someone else''s drone');
SELECT t.refused(format('SELECT transfer_drone(%L, %L, now(), ''theft'')', :'drone', :'C'), 'Only the owner', 'a stranger cannot take over a drone');
SELECT t.refused(format('INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, drone_id, purpose, valid_to, granted_by) VALUES (gen_random_uuid(), %L, %L, %L, ''x'', now() + interval ''1 day'', %L)', :'A', :'C', :'drone', :'cat'), 'row-level security', 'a stranger cannot give itself access');
SELECT t.refused(format('INSERT INTO part_custody (id, component_instance_id, owner_organisation_id, holder_organisation_id, valid_from) VALUES (gen_random_uuid(), %L, %L, %L, now())', :'bat', :'C', :'C'), 'permission denied', 'ownership cannot be written directly');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app;
SELECT t.ok((SELECT count(*) FROM drone) + (SELECT count(*) FROM evidence_source) + (SELECT count(*) FROM organisation) = 0, 'without an organisation in the transaction, nothing is visible');
SELECT t.ok(owner_of_drone(:'drone') = :'A' AND (SELECT count(*) FROM active_organisations()) = 4, 'a background job can find out for whom it works');
COMMIT;

-- 1a. Simulated flights
\set flown 'f1000000-0000-7000-8000-000000000001'
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO simulated_flight (id, drone_id, pilot_id, took_off_at) VALUES (:'flown', :'drone', :'ann', now());
INSERT INTO simulated_leg VALUES (:'flown', 1, 'RISING', NULL, now(), now() + interval '2 seconds', 0, 0, 0, 0, 0, 0, 1.5, 0, 100, 0.1);
SELECT t.refused(format('INSERT INTO simulated_flight (id, drone_id, pilot_id, took_off_at) VALUES (gen_random_uuid(), %L, %L, now())', :'drone', :'ann'), 'uq_simulated_flight_in_the_air', 'a drone flies once at a time');
SELECT t.refused('UPDATE simulated_leg SET charge = 100', 'permission denied', 'a leg that has begun stays as it was');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT count(*) FROM simulated_flight) + (SELECT count(*) FROM simulated_leg) = 0, 'a stranger sees no flight');
SELECT t.refused(format('INSERT INTO simulated_flight (id, drone_id, pilot_id, took_off_at) VALUES (gen_random_uuid(), %L, %L, now())', :'drone', :'cat'), 'row-level security', 'and makes no drone of others fly');
SELECT t.refused(format('INSERT INTO simulated_leg VALUES (%L, 2, ''STEERED'', NULL, now(), now(), 0, 0, 2, 0, 5, 0, 0, 0, 90, 0.1)', :'flown'), 'row-level security', 'and steers none');
SELECT t.ok((SELECT count(*) FROM drones_in_the_air()) = 1, 'the clock of the flights knows that one is in the air, and not whose');
COMMIT;
DELETE FROM simulated_flight;

-- 1b. Fleets, and a person who is limited to one of them
\set eve 'a0000000-0000-7000-8000-0000000000ee'
INSERT INTO person (id, issuer, subject, display_name) VALUES (:'eve', 'test', 'eve', 'Eve');
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO fleet (id, organisation_id, code, name) VALUES ('ffff0000-0000-7000-8000-000000000001', :'A', 'NORTH', 'North'), ('ffff0000-0000-7000-8000-000000000002', :'A', 'SOUTH', 'South');
INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at, fleet_id) VALUES ('d0000000-0000-7000-8000-000000000002', '0199b3d1-0000-7000-8000-000000000001', 'A-2', 'A-SN-2', 'ACTIVE', 1, now() - interval '100 days', 'ffff0000-0000-7000-8000-000000000002');
UPDATE drone SET fleet_id = 'ffff0000-0000-7000-8000-000000000001' WHERE id = :'drone';
SELECT t.ok((SELECT string_agg(f.code, ',' ORDER BY d.public_code) FROM drone d JOIN fleet f ON f.id = d.fleet_id) = 'NORTH,SOUTH', 'a drone can move to a fleet');
COMMIT;
INSERT INTO membership (id, organisation_id, person_id, role, granted_by) VALUES ('eeee0000-0000-7000-8000-000000000001', :'A', :'eve', 'TECHNICIAN', :'ann');
INSERT INTO membership_fleet VALUES ('eeee0000-0000-7000-8000-000000000001', 'ffff0000-0000-7000-8000-000000000001');
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'eve');
SELECT t.ok((SELECT string_agg(public_code, ',') FROM drone) = 'A-1' AND (SELECT count(*) FROM component_instance) = 2, 'a technician of fleet North sees the drones of North and all loose parts');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
INSERT INTO fleet (id, organisation_id, code, name) VALUES ('ffff0000-0000-7000-8000-000000000003', :'C', 'NORTH', 'North of C');
SELECT t.ok((SELECT string_agg(about || ' ' || field, ',') FROM setting_change) = 'FLEET NEW', 'an organisation sees its own changes, and not those of others');
SELECT t.refused(format('INSERT INTO setting_change (organisation_id, about, about_id, field) VALUES (%L, ''FLEET'', gen_random_uuid(), ''NEW'')', :'C'), 'permission denied', 'nobody writes the past by hand');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.refused($q$UPDATE drone SET fleet_id = 'ffff0000-0000-7000-8000-000000000003'$q$, 'another organisation', 'a drone cannot join a fleet of another organisation');
COMMIT;

-- 2. A loose battery is tested, installed and tested again
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, protocol_code, protocol_version, recorded_by, idempotency_key, request_sha256)
VALUES ('11111111-0000-7000-8000-000000000001', :'bat', 'CAPACITY_TEST', 'MEASURED', 'ON_BENCH', now() - interval '60 days', :'A', 'f0000000-0000-7000-8000-00000000000a', 'CAP-TEST', '0.1', :'ann', 'k1', :hash);
INSERT INTO evidence_value VALUES ('11111111-0000-7000-8000-000000000001', 'DISCHARGE_CAPACITY', 8.2, 0.1);
SELECT t.ok((SELECT installation_id IS NULL AND drone_id IS NULL FROM evidence), 'a loose battery can be tested without a drone');
SELECT t.refused($q$INSERT INTO evidence_value VALUES ('11111111-0000-7000-8000-000000000001', 'TEMPERATURE_MAX', 900, null)$q$, 'must be between', 'an impossible value is refused');
SELECT t.refused(format('INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, recorded_by, idempotency_key, request_sha256) VALUES (gen_random_uuid(), %L, ''CAPACITY_TEST'', ''MEASURED'', ''ON_BENCH'', now() - interval ''1 day'', %L, ''f0000000-0000-7000-8000-00000000000a'', %L, ''k2'', %L)', :'bat', :'A', :'ann', :hash), 'check constraint', 'a measured capacity needs a written protocol');
SELECT t.refused(format('INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, recorded_by, idempotency_key, request_sha256) VALUES (gen_random_uuid(), %L, ''INSPECTION'', ''MEASURED'', ''ON_BENCH'', now() + interval ''1 day'', %L, ''f0000000-0000-7000-8000-00000000000a'', %L, ''k3'', %L)', :'bat', :'A', :'ann', :hash), 'check constraint', 'a test in the future is refused');
INSERT INTO component_installation (id, drone_id, component_instance_id, slot_code, valid_from, installed_lifecycle_version) VALUES ('22222222-0000-7000-8000-000000000001', :'drone', :'bat', 'BATTERY_PRIMARY', now() - interval '50 days', 2);
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, protocol_code, protocol_version, recorded_by, idempotency_key, request_sha256)
VALUES ('11111111-0000-7000-8000-000000000002', :'bat', 'CAPACITY_TEST', 'MEASURED', 'IN_DRONE', now() - interval '40 days', :'A', 'f0000000-0000-7000-8000-00000000000a', 'CAP-TEST', '0.1', :'ann', 'k4', :hash);
INSERT INTO evidence_value VALUES ('11111111-0000-7000-8000-000000000002', 'DISCHARGE_CAPACITY', 81, 1);
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.ok((SELECT drone_id = :'drone' AND installation_id = '22222222-0000-7000-8000-000000000001' FROM evidence WHERE idempotency_key = 'k4'), 'a test during an installation remembers the drone');
SELECT t.refused($q$INSERT INTO evidence_value VALUES ('11111111-0000-7000-8000-000000000001', 'PACK_RESISTANCE', 12, null)$q$, 'complete', 'nothing can be added to a finished test');
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, protocol_code, protocol_version, corrects_evidence_id, correction_reason, recorded_by, idempotency_key, request_sha256)
VALUES ('11111111-0000-7000-8000-000000000003', :'bat', 'CAPACITY_TEST', 'MEASURED', 'IN_DRONE', now() - interval '40 days', :'A', 'f0000000-0000-7000-8000-00000000000a', 'CAP-TEST', '0.1', '11111111-0000-7000-8000-000000000002', 'Decimal point missing: 81 should be 8.1', :'ann', 'k5', :hash);
INSERT INTO evidence_value VALUES ('11111111-0000-7000-8000-000000000003', 'DISCHARGE_CAPACITY', 8.1, 0.1);
SELECT t.ok((SELECT count(*) FROM evidence) = 3 AND (SELECT count(*) FROM current_evidence) = 2, 'a correction leaves the wrong test visible, but it no longer counts');
SELECT t.refused(format('INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, protocol_code, protocol_version, corrects_evidence_id, correction_reason, recorded_by, idempotency_key, request_sha256) VALUES (gen_random_uuid(), %L, ''CAPACITY_TEST'', ''MEASURED'', ''ON_BENCH'', now() - interval ''40 days'', %L, ''f0000000-0000-7000-8000-00000000000a'', ''CAP-TEST'', ''0.1'', ''11111111-0000-7000-8000-000000000001'', ''other battery'', %L, ''k6'', %L)', :'bat2', :'A', :'ann', :hash), 'same part', 'a correction cannot jump to another battery');
SELECT t.refused($q$UPDATE evidence SET note = 'x'$q$, 'permission denied', 'the backend cannot edit a test');
COMMIT;

-- 3. Results
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO part_assessment (id, component_instance_id, kind, method_code, method_version, status, capacity_retention, uncertainty, simulated, input_sha256, result, organisation_id, assessed_by)
VALUES ('33333333-0000-7000-8000-000000000001', :'bat', 'MEASURED_CAPACITY', 'CAPACITY-RETENTION', '1', 'VALID', 0.81, 0.01, false, :hash, '{}', :'A', :'ann');
INSERT INTO part_assessment_evidence VALUES ('33333333-0000-7000-8000-000000000001', '11111111-0000-7000-8000-000000000003');
SELECT t.refused(format('INSERT INTO part_assessment (id, component_instance_id, kind, method_code, method_version, status, capacity_retention, simulated, input_sha256, result, organisation_id, assessed_by) VALUES (gen_random_uuid(), %L, ''ESTIMATED_CAPACITY'', ''X'', ''1'', ''VALID'', 0.8, false, %L, ''{}'', %L, %L)', :'bat', :hash, :'A', :'ann'), 'check constraint', 'an estimate without its uncertainty is refused');
SELECT t.refused(format('INSERT INTO part_assessment (id, component_instance_id, kind, method_code, method_version, status, simulated, input_sha256, result, organisation_id, assessed_by) VALUES (gen_random_uuid(), %L, ''MEASURED_CAPACITY'', ''X'', ''1'', ''INSUFFICIENT_DATA'', false, %L, ''{}'', %L, %L)', :'bat', :hash, :'A', :'ann'), 'check constraint', '"insufficient data" must say why');
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, recorded_by, idempotency_key, request_sha256)
VALUES ('11111111-0000-7000-8000-000000000004', :'bat2', 'FLIGHT_SUMMARY', 'SIMULATED', 'IN_DRONE', now() - interval '2 days', :'A', 'f0000000-0000-7000-8000-00000000000a', :'ann', 'k7', :hash);
INSERT INTO part_assessment (id, component_instance_id, kind, method_code, method_version, status, capacity_retention, uncertainty, simulated, input_sha256, result, organisation_id, assessed_by)
VALUES ('33333333-0000-7000-8000-000000000002', :'bat2', 'ESTIMATED_CAPACITY', 'X', '1', 'VALID', 0.9, 0.05, false, :hash, '{}', :'A', :'ann');
SELECT t.refused($q$INSERT INTO part_assessment_evidence VALUES ('33333333-0000-7000-8000-000000000002', '11111111-0000-7000-8000-000000000004')$q$, 'simulated', 'simulated data can never produce a result that looks real');
COMMIT;

-- 3b. Devices and imports
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', '');
INSERT INTO evidence_source (id, organisation_id, kind, name) VALUES ('f0000000-0000-7000-8000-0000000000a1', :'A', 'LIVE_LINK', 'Drone link A'), ('f0000000-0000-7000-8000-0000000000a2', :'A', 'SIMULATOR', 'Simulator'),
       ('f0000000-0000-7000-8000-0000000000a3', :'A', 'BENCH_TESTER', 'Bench with a cable');
SELECT t.refused(format('INSERT INTO evidence_source (id, organisation_id, kind, name) VALUES (gen_random_uuid(), %L, ''SIMULATOR'', ''Another one'')', :'A'), 'duplicate key', 'an organisation has one simulator');
SELECT t.refused($q$UPDATE evidence_source SET client_id = 'device-a1' WHERE id = 'f0000000-0000-7000-8000-0000000000a1'$q$, 'permission denied', 'the program cannot give a device an account, only whoever runs AERIS can');
SELECT t.refused(format('INSERT INTO evidence_source (id, organisation_id, kind, name, client_id) VALUES (gen_random_uuid(), %L, ''LIVE_LINK'', ''Mine'', ''device-b1'')', :'A'), 'permission denied', 'nor add one that has it already');
RESET ROLE; UPDATE evidence_source SET client_id = CASE id WHEN 'f0000000-0000-7000-8000-0000000000a1' THEN 'device-a1' ELSE 'device-a3' END WHERE id IN ('f0000000-0000-7000-8000-0000000000a1', 'f0000000-0000-7000-8000-0000000000a3'); SET LOCAL ROLE aeris_app;
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, external_key, idempotency_key, request_sha256)
VALUES ('11111111-0000-7000-8000-0000000000d1', :'bat2', 'FLIGHT_SUMMARY', 'MEASURED', 'IN_DRONE', now() - interval '3 days', :'A', 'f0000000-0000-7000-8000-0000000000a1', 'flight-77', 'd1', :hash);
SELECT t.ok((SELECT recorded_by IS NULL FROM evidence WHERE idempotency_key = 'd1'), 'a device can report on its own');
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, idempotency_key, request_sha256)
VALUES ('11111111-0000-7000-8000-0000000000d3', :'bat2', 'INSPECTION', 'MEASURED', 'ON_BENCH', now() - interval '3 days', :'A', 'f0000000-0000-7000-8000-0000000000a3', 'd1b', :hash);
SELECT t.ok((SELECT recorded_by IS NULL FROM evidence WHERE idempotency_key = 'd1b'), 'and so can a tester with an account of its own');
SELECT t.ok((SELECT organisation_id = :'A' FROM sign_in_device('device-a1')) AND NOT EXISTS (SELECT 1 FROM sign_in_device('nobody')), 'a device speaks only for its own organisation');
SELECT t.refused(format('INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, external_key, idempotency_key, request_sha256) VALUES (gen_random_uuid(), %L, ''FLIGHT_SUMMARY'', ''MEASURED'', ''IN_DRONE'', now() - interval ''3 days'', %L, ''f0000000-0000-7000-8000-0000000000a1'', ''flight-77'', ''d2'', %L)', :'bat2', :'A', :hash), 'duplicate key', 'the same flight never loads twice');
SELECT t.refused(format('INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, idempotency_key, request_sha256) VALUES (gen_random_uuid(), %L, ''INSPECTION'', ''MEASURED'', ''ON_BENCH'', now() - interval ''3 days'', %L, ''f0000000-0000-7000-8000-00000000000a'', ''d3'', %L)', :'bat2', :'A', :hash), 'without a person', 'a tester without an account always needs a person');
SELECT t.refused(format('INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, idempotency_key, request_sha256) VALUES (gen_random_uuid(), %L, ''FLIGHT_SUMMARY'', ''MEASURED'', ''IN_DRONE'', now() - interval ''3 days'', %L, ''f0000000-0000-7000-8000-0000000000a2'', ''d4'', %L)', :'bat2', :'A', :hash), 'always labelled', 'the simulator cannot pretend to measure');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO stored_file (id, organisation_id, sha256, size_bytes, media_type, original_name, storage_key, uploaded_by, keep_until) VALUES ('55555555-0000-7000-8000-000000000001', :'A', :hash, 100, 'text/csv', 'log.csv', gen_random_uuid(), :'ann', current_date + 365);
SELECT t.refused(format('INSERT INTO import_batch (id, organisation_id, source_id, file_id, adapter, adapter_version, status, rows_read, rows_added, started_by) VALUES (gen_random_uuid(), %L, ''f0000000-0000-7000-8000-00000000000a'', ''55555555-0000-7000-8000-000000000001'', ''bench-csv'', ''1'', ''DONE'', 10, 8, %L)', :'A', :'ann'), 'check constraint', 'an import must account for every row');
SELECT t.refused(format('INSERT INTO import_batch (id, organisation_id, source_id, file_id, adapter, adapter_version, started_by) VALUES (gen_random_uuid(), %L, ''f0000000-0000-7000-8000-00000000000b'', ''55555555-0000-7000-8000-000000000001'', ''bench-csv'', ''1'', %L)', :'A', :'ann'), 'foreign key', 'an import cannot use another organisation''s tester');
COMMIT;

-- 4. Protected history, also against the database administrator
SELECT t.refused($q$UPDATE component_installation SET slot_code = 'X' WHERE id = '22222222-0000-7000-8000-000000000001'$q$, 'Only the end', 'an installation cannot be moved to another slot');
SELECT t.refused($q$DELETE FROM component_installation WHERE id = '22222222-0000-7000-8000-000000000001'$q$, 'keeps history', 'an installation cannot be deleted');
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.refused(format('SELECT transfer_part(gen_random_uuid(), %L, %L, %L, now(), ''sold'')', :'bat', :'B', :'B'), 'Remove the part', 'an installed battery cannot be sold on its own');
UPDATE component_installation SET valid_to = now() - interval '10 days', removed_lifecycle_version = 3 WHERE id = '22222222-0000-7000-8000-000000000001';
SELECT t.ok((SELECT valid_to IS NOT NULL FROM component_installation), 'taking a battery out still works');
COMMIT;
SELECT t.refused($q$UPDATE component_installation SET valid_to = now() WHERE id = '22222222-0000-7000-8000-000000000001'$q$, 'already closed', 'a closed installation cannot change again');
SELECT t.ok((SELECT count(*) FROM check_history(:'bat')) + (SELECT count(*) FROM check_history(:'drone')) = 0 AND (SELECT length FROM history_chain WHERE asset_id = :'bat') >= 5, 'the seals of the battery and the drone are intact');
SELECT fingerprint AS before FROM take_history_checkpoint() \gset
BEGIN;
SET LOCAL session_replication_role = replica; -- an attacker who switches all triggers off
UPDATE evidence_value SET value = 9.9 WHERE evidence_id = '11111111-0000-7000-8000-000000000003';
SELECT t.ok((SELECT string_agg(problem, ',') FROM check_history(:'bat')) = 'the record was changed', 'a secretly changed test value is found');
UPDATE evidence_value SET value = 8.1 WHERE evidence_id = '11111111-0000-7000-8000-000000000003';
UPDATE history_seal SET record_sha256 = repeat('1', 64) WHERE asset_id = :'bat' AND position = 2;
SELECT t.ok((SELECT string_agg(problem, ',') FROM check_history(:'bat')) = 'the chain is broken here', 'a changed seal is found');
ROLLBACK;
BEGIN; SET LOCAL session_replication_role = replica;
DELETE FROM history_seal WHERE asset_id = :'bat' AND position = (SELECT max(position) FROM history_seal WHERE asset_id = :'bat');
SELECT t.ok((SELECT string_agg(problem, ',') FROM check_history(:'bat')) LIKE '%links are missing at the end', 'a removed last record is found');
ROLLBACK;
BEGIN; SET LOCAL session_replication_role = replica;
UPDATE component_installation SET valid_from = valid_from - interval '1 day' WHERE id = '22222222-0000-7000-8000-000000000001';
SELECT t.ok('the record was changed' = ALL (ARRAY[(SELECT string_agg(problem, ',') FROM check_history(:'bat')), (SELECT string_agg(problem, ',') FROM check_history(:'drone'))]), 'where a battery was belongs to the history of the battery and of the drone');
ROLLBACK;
BEGIN; SET LOCAL session_replication_role = replica;
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, note, recorded_by, idempotency_key, request_sha256)
SELECT gen_random_uuid(), component_instance_id, 'INSPECTION', basis, place, observed_at, organisation_id, source_id, 'No damage', recorded_by, 'slipped-in', request_sha256 FROM evidence WHERE id = '11111111-0000-7000-8000-000000000003';
SELECT t.ok((SELECT string_agg(problem, ',') FROM check_history(:'bat')) = 'the record has no seal', 'a record that somebody slipped in is found');
ROLLBACK;
-- The perfect attacker: changes a value, repairs every link behind it, and leaves no trace inside the database.
SELECT taken_at AS moment FROM history_checkpoint ORDER BY id DESC LIMIT 1 \gset
BEGIN; SET LOCAL session_replication_role = replica;
UPDATE evidence_value SET value = 9.9 WHERE evidence_id = '11111111-0000-7000-8000-000000000003';
DO $$
DECLARE s history_seal; before char(64) := repeat('0', 64); h char(64); asset uuid := (SELECT component_instance_id FROM evidence WHERE id = '11111111-0000-7000-8000-000000000003');
BEGIN
    FOR s IN SELECT * FROM history_seal WHERE asset_id = asset ORDER BY position LOOP
        h := CASE WHEN s.record_id = '11111111-0000-7000-8000-000000000003' THEN record_fingerprint(s.table_name, s.record_id) ELSE s.record_sha256 END;
        before := sha256_hex(before || '|' || s.position || '|' || s.table_name || '|' || s.record_id || '|' || h);
        UPDATE history_seal SET record_sha256 = h, link_sha256 = before WHERE asset_id = asset AND position = s.position;
    END LOOP;
    UPDATE history_chain SET head_sha256 = before WHERE asset_id = asset;
END $$;
SELECT t.ok((SELECT count(*) FROM check_history(:'bat')) = 0 AND (SELECT fingerprint FROM history_fingerprint_at(:'moment')) <> :'before', 'a perfect forgery is found by the checkpoint outside');
ROLLBACK;

-- 5. A repair shop gets access, does its work and loses access again
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, component_instance_id, can_add_evidence, purpose, valid_from, valid_to, granted_by)
VALUES ('44444444-0000-7000-8000-000000000001', :'A', :'B', :'bat', true, 'Yearly battery test', now() - interval '1 hour', now() + interval '30 days', :'ann');
SELECT t.refused(format('INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, component_instance_id, purpose, valid_to, granted_by) VALUES (gen_random_uuid(), %L, %L, %L, ''for ever'', now() + interval ''10 years'', %L)', :'A', :'B', :'bat', :'ann'), 'check constraint', 'access without an end is refused');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.ok((SELECT count(*) FROM component_instance) = 1 AND (SELECT count(*) FROM evidence) = 3 AND (SELECT count(*) FROM drone) = 0, 'the shop sees this one battery and its tests, not the drone');
INSERT INTO evidence_source (id, organisation_id, kind, name) VALUES ('f0000000-0000-7000-8000-00000000000b', :'B', 'BENCH_TESTER', 'Bench B');
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, recorded_by, idempotency_key, request_sha256)
VALUES ('11111111-0000-7000-8000-000000000005', :'bat', 'RESISTANCE_TEST', 'MEASURED', 'ON_BENCH', now() - interval '1 day', :'B', 'f0000000-0000-7000-8000-00000000000b', :'bob', 'k1', :hash);
SELECT t.refused(format('INSERT INTO decision (id, component_instance_id, route, reason, organisation_id, decided_by) VALUES (gen_random_uuid(), %L, ''RECYCLE'', ''x'', %L, %L)', :'bat', :'B', :'bob'), 'row-level security', 'the shop can test, but only the owner decides');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.ok((SELECT count(*) FROM evidence WHERE organisation_id = :'B') = 1, 'the owner sees what the shop measured, and who measured it');
UPDATE access_grant SET revoked_at = now() WHERE id = '44444444-0000-7000-8000-000000000001'; COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.ok((SELECT string_agg(idempotency_key || organisation_id, ',') FROM evidence) = 'k1' || :'B' AND (SELECT count(*) FROM component_instance) = 1, 'after the owner withdraws access, the shop keeps its own test and nothing else');
SELECT t.refused(format('INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, recorded_by, idempotency_key, request_sha256) VALUES (gen_random_uuid(), %L, ''RESISTANCE_TEST'', ''MEASURED'', ''ON_BENCH'', now() - interval ''1 day'', %L, ''f0000000-0000-7000-8000-00000000000b'', %L, ''k9'', %L)', :'bat', :'B', :'bob', :hash), 'row-level security', 'and it can add nothing new');
COMMIT;

-- 5b. A test at the wrong battery is taken back, and whoever decided with a wrong test hears about it
INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, component_instance_id, can_add_evidence, purpose, valid_from, valid_to, granted_by)
VALUES ('44444444-0000-7000-8000-000000000002', :'A', :'B', :'bat', true, 'Second try', now() - interval '1 hour', now() + interval '1 day', :'ann');
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.refused(format('INSERT INTO evidence_withdrawal (id, evidence_id, component_instance_id, reason, organisation_id, withdrawn_by) VALUES (gen_random_uuid(), ''11111111-0000-7000-8000-000000000003'', %L, ''Not ours'', %L, %L)', :'bat', :'B', :'bob'), 'Only the organisation', 'a guest cannot take back what the owner wrote');
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, recorded_by, idempotency_key, request_sha256)
VALUES ('11111111-0000-7000-8000-000000000007', :'bat', 'RESISTANCE_TEST', 'MEASURED', 'ON_BENCH', now() - interval '2 days', :'B', 'f0000000-0000-7000-8000-00000000000b', :'bob', 'k7', :hash);
INSERT INTO part_assessment (id, component_instance_id, kind, method_code, method_version, status, capacity_retention, uncertainty, simulated, input_sha256, result, organisation_id, assessed_by)
VALUES ('33333333-0000-7000-8000-000000000007', :'bat', 'MEASURED_CAPACITY', 'X', '1', 'VALID', 0.5, 0.01, false, :hash, '{}', :'B', :'bob');
INSERT INTO part_assessment_evidence VALUES ('33333333-0000-7000-8000-000000000007', '11111111-0000-7000-8000-000000000007');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO decision (id, component_instance_id, route, reason, assessment_id, organisation_id, decided_by) VALUES ('77777777-0000-7000-8000-000000000001', :'bat', 'REPAIR', 'Only half is left', '33333333-0000-7000-8000-000000000007', :'A', :'ann');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
INSERT INTO evidence_withdrawal (id, evidence_id, component_instance_id, reason, organisation_id, withdrawn_by) VALUES ('88888888-0000-7000-8000-000000000001', '11111111-0000-7000-8000-000000000007', :'bat', 'It was another battery', :'B', :'bob');
SELECT t.ok(EXISTS (SELECT 1 FROM evidence WHERE id = '11111111-0000-7000-8000-000000000007') AND NOT EXISTS (SELECT 1 FROM current_evidence WHERE id = '11111111-0000-7000-8000-000000000007'), 'a test that was taken back stays readable and no longer counts');
SELECT t.refused(format('INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, corrects_evidence_id, correction_reason, recorded_by, idempotency_key, request_sha256) VALUES (gen_random_uuid(), %L, ''RESISTANCE_TEST'', ''MEASURED'', ''ON_BENCH'', now(), %L, ''f0000000-0000-7000-8000-00000000000b'', ''11111111-0000-7000-8000-000000000007'', ''x'', %L, ''k8'', %L)', :'bat', :'B', :'bob', :hash), 'taken back', 'and nobody can correct it any more');
SELECT t.ok(NOT EXISTS (SELECT 1 FROM work_item), 'the shop does not see what the owner has to do');
COMMIT;
SELECT t.refused($q$UPDATE evidence_withdrawal SET reason = 'nicer' WHERE id = '88888888-0000-7000-8000-000000000001'$q$, 'keeps history', 'nobody can change afterwards why a test was taken back');
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.ok((SELECT count(*) FROM evidence_withdrawal) = 1 AND (SELECT kind = 'DECISION_NEEDED' AND assigned_to = :'ann' FROM work_item WHERE status = 'OPEN' AND component_instance_id = :'bat' AND kind = 'DECISION_NEEDED'), 'the owner decided with that test, so the person who decided gets a to-do');
SELECT t.refused(format('INSERT INTO evidence_withdrawal (id, evidence_id, component_instance_id, reason, organisation_id, withdrawn_by) VALUES (gen_random_uuid(), ''11111111-0000-7000-8000-000000000002'', %L, ''Late'', %L, %L)', :'bat', :'A', :'ann'), 'corrected before', 'a test that was corrected cannot be taken back, only its correction');
COMMIT;
SELECT t.ok(NOT EXISTS (SELECT 1 FROM check_history(:'bat')), 'the history stays intact through all of this');
UPDATE access_grant SET revoked_at = now() WHERE id = '44444444-0000-7000-8000-000000000002';

-- 6. The battery is sold
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT transfer_part(gen_random_uuid(), :'bat', :'B', :'B', now() - interval '1 hour', 'sold');
INSERT INTO decision (id, component_instance_id, route, reason, organisation_id, decided_by) SELECT gen_random_uuid(), :'bat2', 'KEEP', 'Still good', :'A', :'ann';
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.ok((SELECT count(*) FROM evidence WHERE component_instance_id = :'bat') = 5, 'the new owner receives the full technical history');
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, recorded_by, idempotency_key, request_sha256)
VALUES ('11111111-0000-7000-8000-000000000006', :'bat', 'INSPECTION', 'MEASURED', 'ON_BENCH', now(), :'B', 'f0000000-0000-7000-8000-00000000000b', :'bob', 'k2', :hash);
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.ok((SELECT count(*) FROM evidence WHERE component_instance_id = :'bat') = 5 AND NOT EXISTS (SELECT 1 FROM evidence WHERE idempotency_key = 'k2' AND organisation_id = :'B'), 'the old owner keeps the records of its own time and sees nothing newer');
SELECT t.ok((SELECT count(*) FROM component_instance WHERE id = :'bat') = 1, 'the old owner''s drone history still shows which battery it had');
SELECT t.refused(format('SELECT transfer_part(gen_random_uuid(), %L, %L, %L, now(), ''again'')', :'bat', :'C', :'C'), 'Only the owner', 'the old owner cannot sell it a second time');
COMMIT;
-- a drone is sold with the battery that is in it
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO component_installation (id, drone_id, component_instance_id, slot_code, valid_from, installed_lifecycle_version) VALUES (gen_random_uuid(), :'drone', :'bat2', 'BATTERY_PRIMARY', now() - interval '5 days', 4);
SELECT transfer_drone(:'drone', :'C', now() - interval '1 minute', 'sold'); COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT count(*) FROM drone WHERE fleet_id IS NULL) = 1 AND (SELECT count(*) FROM component_instance WHERE id = :'bat2') = 1 AND (SELECT owner_organisation_id FROM part_custody WHERE component_instance_id = :'bat2' AND valid_to IS NULL) = :'C', 'a sold drone takes its installed battery along');
COMMIT;

-- 7. Identity, models and labels
WITH m AS (INSERT INTO battery_model (component_type_id, chemistry, nominal_voltage_v, rated_capacity_ah, rated_energy_wh, mass_kg) VALUES (:'btype', 'LIPO', 52, 41, 2132, 14.7) RETURNING component_type_id)
INSERT INTO battery_model_source (component_type_id, field, document, stated_as, source_url, retrieved_on)
SELECT component_type_id, f, 'Data sheet, page 1', 'as written', 'https://halden.example/', current_date FROM m, unnest(ARRAY['chemistry', 'nominalVoltageV', 'ratedCapacityAh', 'ratedEnergyWh', 'massKg']) f;
\set own '66666666-0000-7000-8000-000000000001'
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.ok((SELECT value = 'S-1' AND status = 'ACTIVE' AND recorded_by = :'ann' FROM part_identifier WHERE component_instance_id = :'bat'), 'a serial number that an older program writes on the part becomes a number like all others');
SELECT t.refused(format('INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value) VALUES (gen_random_uuid(), %L, %L, ''MAKER_SERIAL'', ''SN-77'')', :'bat', :'btype'), 'uq_part_identifier_one_of_a_kind', 'a part has one serial number of the maker at a time');
UPDATE part_identifier SET status = 'WRONG', note = 'Typing mistake' WHERE component_instance_id = :'bat';
INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value, recorded_by) VALUES ('99999999-0000-7000-8000-000000000001', :'bat', :'btype', 'MAKER_SERIAL', 'SN-77', :'bob');
INSERT INTO component_instance (id, public_code, component_type_id, status, created_at, no_number_reason) VALUES ('e0000000-0000-7000-8000-000000000009', 'BAT-B', :'btype', 'AVAILABLE', now(), NULL);
SELECT t.refused('SET CONSTRAINTS ALL IMMEDIATE', 'needs a number, or the reason', 'no part without a number or the reason why it has none');
SELECT t.refused(format('INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value) VALUES (gen_random_uuid(), ''e0000000-0000-7000-8000-000000000009'', %L, ''MAKER_SERIAL'', %L)', :'btype', n), 'uq_part_identifier_active', 'the same number twice is noticed: ' || n) FROM unnest(ARRAY['sn-77', 'SN 77', 'Sn‑77', 'SN-٧٧', 'ＳＮ７７']) n;
SELECT t.refused(format('INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value) VALUES (gen_random_uuid(), ''e0000000-0000-7000-8000-000000000009'', %L, ''MAKER_SERIAL'', ''--'')', :'btype'), 'says_something', 'a number of dashes is no number');
INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value, status, note) VALUES ('99999999-0000-7000-8000-000000000002', 'e0000000-0000-7000-8000-000000000009', :'btype', 'MAKER_SERIAL', 'SN-77', 'DISPUTED', 'Two packs carry this number');
SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED;
SELECT t.ok((SELECT count(*) FROM part_identifier WHERE value = 'SN-77') = 2 AND (SELECT count(*) FROM work_item WHERE kind = 'IDENTITY_DISPUTED' AND status = 'OPEN') = 2, 'and can be recorded as disputed, with a to-do for each of the two');
SELECT t.ok((SELECT string_agg(public_code || ' ' || coalesce(serial_number, '-'), ', ' ORDER BY public_code) FROM component_instance WHERE id IN (:'bat', 'e0000000-0000-7000-8000-000000000009')) = 'BAT-A SN-77, BAT-B -', 'a disputed number never stands on the part as if it were clear');
SELECT t.ok((SELECT string_agg(same || ' ' || status, ', ' ORDER BY status) FROM parts_with_number(:'btype', 's n 77')) = 'true ACTIVE, true DISPUTED', 'a question for a number finds both');
SELECT t.refused($q$INSERT INTO component_type (id, type_code, name, category) VALUES (gen_random_uuid(), 'X-1', 'X-1', 'BATTERY')$q$, 'row-level security', 'nobody adds to the shared list of models');
UPDATE component_type SET name = 'changed'; UPDATE battery_model SET mass_kg = 1;
SELECT t.ok((SELECT count(*) FROM component_type WHERE name = 'changed') + (SELECT count(*) FROM battery_model WHERE mass_kg = 1) = 0, 'and nobody changes a model of the shared list');
INSERT INTO component_type (id, type_code, name, category, manufacturer, organisation_id) VALUES (:'own', 'HX-90', 'Halden HX-90', 'BATTERY', 'Halden', :'B');
SELECT t.refused(format('INSERT INTO component_type (id, type_code, name, category, organisation_id) VALUES (gen_random_uuid(), ''hx-90'', ''Twice'', ''BATTERY'', %L)', :'B'), 'duplicate key', 'the same model twice in one organisation is noticed');
SELECT t.refused(format('INSERT INTO battery_model (component_type_id, chemistry, nominal_voltage_v, rated_capacity_ah, rated_energy_wh, mass_kg) VALUES (%L, ''LIPO'', 52, 41000, 2132, 14.7)', :'own'), 'check constraint', 'milliampere-hours typed as ampere-hours are refused');
INSERT INTO battery_model (component_type_id, nominal_voltage_v, rated_capacity_ah, mass_kg, public_fields) VALUES (:'own', 52, 41, 14.7, '{"warranty": "12 months"}');
INSERT INTO battery_model_source (component_type_id, field, document, stated_as, source_url, retrieved_on) SELECT :'own', f, 'Data sheet, page 1', 'as written', 'https://halden.example/', current_date FROM unnest(ARRAY['nominalVoltageV', 'ratedCapacityAh', 'massKg']) f;
SELECT t.refused('SET CONSTRAINTS ALL IMMEDIATE', 'Missing: publicFields.warranty', 'a value without its source is refused, also a field of the EU passport');
SELECT t.refused(format($q$INSERT INTO battery_model_source (component_type_id, field, document, stated_as, source_url, retrieved_on) VALUES (%L, 'publicFields.warranty', 'Card', '12 months', 'javascript:alert(1)', current_date)$q$, :'own'), 'source_url_check', 'an address is a web address, and no program');
INSERT INTO battery_model_source (component_type_id, field, document, stated_as, source_url, retrieved_on) VALUES (:'own', 'publicFields.warranty', 'Warranty card', '12 months', '', current_date);
SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED;
SELECT t.ok(true, 'with all sources the model is accepted, and what the maker does not say stays empty');
UPDATE battery_model SET mass_kg = 14.8, saved_at = clock_timestamp() WHERE component_type_id = :'own';
DELETE FROM battery_model_source WHERE component_type_id = :'own' AND field = 'massKg';
SELECT t.refused('SET CONSTRAINTS ALL IMMEDIATE', 'Missing: massKg', 'a source cannot be taken away from its value');
INSERT INTO battery_model_source (component_type_id, field, document, stated_as, source_url, retrieved_on) VALUES (:'own', 'massKg', 'Data sheet, second edition, page 1', '14.8 kg', 'https://halden.example/', current_date);
SELECT t.ok((SELECT (before ->> 'mass_kg')::numeric = 14.7 AND changed_by = :'bob' AND jsonb_array_length(before -> 'sources') = 4 AND before #>> '{type,name}' = 'Halden HX-90' FROM battery_model_history), 'a changed model keeps its old values, their sources and its name');
SELECT t.refused('UPDATE battery_model_history SET changed_at = now()', 'permission denied', 'the history of a model cannot be edited');
INSERT INTO battery_unit (component_instance_id, manufactured_month, manufactured_place, first_used_on) VALUES (:'bat', '2025-03-01', 'Shenzhen', '2025-06-10');
SELECT t.refused($q$UPDATE battery_unit SET manufactured_month = '2025-08-01'$q$, 'check constraint', 'a battery cannot be used before it was made');
INSERT INTO stored_file (id, organisation_id, sha256, size_bytes, media_type, original_name, storage_key, uploaded_by, keep_until) VALUES ('55555555-0000-7000-8000-000000000002', :'B', :hash, 100, 'application/pdf', 'report.pdf', gen_random_uuid(), :'bob', current_date + 365);
SELECT t.refused(format('INSERT INTO model_document (component_type_id, file_id, kind, access_level, added_by) VALUES (%L, ''55555555-0000-7000-8000-000000000002'', ''TEST_REPORT'', ''PUBLIC'', %L)', :'own', :'bob'), 'check constraint', 'a test report can never be made public');
INSERT INTO part_label (token, component_instance_id, created_by) VALUES ('0123456789ABCDEFGHJKMNPQRS', :'bat', :'bob');
SELECT t.ok(public_passport('0123456789ABCDEFGHJKMNPQRS') ->> 'ratedCapacityAh' = '41', 'a scanned label opens the public passport');
SELECT t.ok(public_passport('0123456789ABCDEFGHJKMNPQRS')::text !~* 'retention|health|owner|serial|SN-77|8\.1|Shenzhen|2025', 'the public passport shows no health, owner or serial number');
SELECT t.ok(public_passport('00000000000000000000000000') IS NULL, 'an unknown label shows nothing');
COMMIT;

-- 7a. Which battery is this? (V14)
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.refused($q$UPDATE part_identifier SET value = 'SN-78' WHERE status = 'ACTIVE'$q$, 'permission denied', 'a recorded number is never overwritten');
SELECT t.refused($q$UPDATE part_identifier SET note = 'x' WHERE status = 'WRONG'$q$, 'has ended', 'and a number that has ended stays as it is');
SELECT t.refused($q$DELETE FROM part_identifier$q$, 'permission denied', 'nobody removes a number');
SELECT t.ok((SELECT was = 'ACTIVE' AND status = 'WRONG' AND note = 'Typing mistake' AND changed_by = :'bob' FROM part_identifier_change), 'every change of a number says who, when and why');
SELECT t.ok((SELECT count(*) FROM parts_with_number(:'btype', '5N-77') WHERE NOT same) = 2, 'S and 5 look alike: a hint, not the same number');
UPDATE part_identifier SET status = 'WRONG', note = 'The plate says SN-71' WHERE id = '99999999-0000-7000-8000-000000000001';
SELECT t.ok(NOT number_is_used_twice(:'bat') AND number_is_used_twice('e0000000-0000-7000-8000-000000000009') AND (SELECT string_agg(status, ',' ORDER BY status) FROM work_item WHERE kind = 'IDENTITY_DISPUTED') = 'DONE,OPEN',
    'when one of the two was typed wrong, its to-do is done, and the other one still has to be made clear');
UPDATE part_identifier SET status = 'ACTIVE', note = 'The other one was typed wrong' WHERE id = '99999999-0000-7000-8000-000000000002';
SELECT t.ok((SELECT count(*) FROM work_item WHERE kind = 'IDENTITY_DISPUTED' AND status = 'OPEN') = 0 AND (SELECT serial_number = 'SN-77' FROM component_instance WHERE public_code = 'BAT-B'), 'then the number counts, and nothing is left to do');
SELECT t.ok(next_part_code('BAT') = 'BAT-0001', 'the first code of an organisation');
INSERT INTO component_instance (id, public_code, component_type_id, status, created_at, no_number_reason) VALUES ('e0000000-0000-7000-8000-000000000029', 'BAT-0001', :'btype', 'AVAILABLE', now(), 'The plate is gone'), (gen_random_uuid(), 'BAT-09999', :'btype', 'AVAILABLE', now(), 'The plate is gone');
SELECT t.ok(next_part_code('BAT') = 'BAT-10000', 'and the next one, also after the ten thousandth');
SELECT t.refused(format('INSERT INTO component_instance (id, public_code, component_type_id, status, created_at) VALUES (gen_random_uuid(), ''bat-0001'', %L, ''AVAILABLE'', now())', :'btype'), 'uq_component_instance_code', 'a code is unique in its organisation');
UPDATE component_instance SET public_code = 'PACK-7' WHERE id = 'e0000000-0000-7000-8000-000000000029';
SELECT t.ok((SELECT value = 'BAT-0001' AND scheme = 'OWN_CODE' AND ended_at IS NOT NULL FROM part_identifier WHERE component_instance_id = 'e0000000-0000-7000-8000-000000000029'), 'a new code keeps the old one findable, because it stands on the old sticker');
INSERT INTO electronics_change (id, component_instance_id, changed_at, cycles_before, cycles_are_exact, organisation_id, recorded_by) VALUES (gen_random_uuid(), :'bat', now(), 96, true, :'B', :'bob');
SELECT t.refused('UPDATE electronics_change SET cycles_before = 0', 'permission denied', 'the cycles of the old electronics cannot be made smaller later');
SELECT t.refused($q$DELETE FROM electronics_change$q$, 'permission denied', 'or go away');
UPDATE battery_unit SET first_used_on = '2025-06-12', changed_by = :'bob', changed_at = clock_timestamp() WHERE component_instance_id = :'bat';
SELECT t.ok((SELECT string_agg(changes::text, ' ' ORDER BY changed_at) FROM battery_unit_history WHERE component_instance_id = :'bat' AND changes ? 'first_used_on') LIKE '%{"first_used_on": ["2025-06-10", "2025-06-12"]}', 'a changed fact keeps its old value');
SELECT t.refused(format('INSERT INTO battery_unit_history (id, component_instance_id, changed_at, changes) VALUES (gen_random_uuid(), %L, now(), ''{}'')', :'bat'), 'permission denied', 'nobody writes this history by hand');
COMMIT;
SELECT t.ok((SELECT count(*) FROM check_history(:'bat')) = 0 AND (SELECT count(*) FROM check_history('e0000000-0000-7000-8000-000000000029')) = 0, 'all of that is sealed, and the history is intact');
BEGIN; UPDATE battery_unit SET manufactured_place = 'Elsewhere' WHERE component_instance_id = :'bat';
ALTER TABLE battery_unit DISABLE TRIGGER USER; UPDATE battery_unit SET manufactured_month = '2025-05-01' WHERE component_instance_id = :'bat';
ALTER TABLE component_instance DISABLE TRIGGER USER; UPDATE component_instance SET created_at = created_at - interval '1 year' WHERE id = :'bat';
SELECT t.ok((SELECT string_agg(table_name, ' ' ORDER BY table_name) FROM check_history(:'bat')) = 'battery_unit component_instance', 'somebody who makes a battery younger or older behind the back of AERIS is found out');
ROLLBACK;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, component_instance_id, can_add_evidence, purpose, valid_to, granted_by) VALUES ('88888888-0000-7000-8000-000000000001', :'B', :'A', :'bat', true, 'second opinion', now() + interval '1 day', :'bob');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.refused(format('INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value) VALUES (gen_random_uuid(), %L, %L, ''OTHER'', ''GUEST-1'')', :'bat', :'btype'), 'row-level security', 'a guest may add tests, but not say which battery it is');
UPDATE component_instance SET public_code = 'MINE' WHERE id = :'bat'; UPDATE battery_unit SET batch_code = 'MINE' WHERE component_instance_id = :'bat';
SELECT t.ok((SELECT public_code <> 'MINE' FROM component_instance WHERE id = :'bat') AND (SELECT batch_code IS NULL FROM battery_unit WHERE component_instance_id = :'bat'), 'and changes no fact either');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT count(*) FROM parts_with_number(:'btype', 'SN-77') WHERE component_instance_id IS NULL AND value IS NULL AND same) = 1 AND (SELECT count(*) FROM parts_with_number(:'btype', '5N-77')) = 0,
    'a stranger learns that the number exists, and neither where nor how it is written, and gets no hint about a similar one');
SELECT t.ok((SELECT count(*) FROM part_identifier_change) + (SELECT count(*) FROM battery_unit_history) + (SELECT count(*) FROM electronics_change) = 0, 'and nothing else');
SELECT t.ok(next_part_code('BAT') = 'BAT-0001', 'every organisation counts for itself');
INSERT INTO component_instance (id, public_code, component_type_id, status, created_at, no_number_reason) VALUES (gen_random_uuid(), 'PACK-7', :'btype', 'AVAILABLE', now(), 'The plate is gone');
SELECT t.ok(true, 'two organisations may use the same code');
COMMIT;

-- 7c. Partners, and what ends with a sale (V14)
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.ok((SELECT partner_code ~ '^[0-9A-HJKMNP-TV-Z]{10}$' FROM organisation WHERE id = :'B') AND (SELECT count(*) FROM organisation WHERE id = :'C') = 0, 'every organisation has a code for its partners, and strangers stay invisible');
COMMIT;
SELECT partner_code AS code_of_c FROM organisation WHERE id = :'C' \gset
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.ok((SELECT name FROM find_partner(lower(:'code_of_c'))) = 'Stranger C' AND (SELECT count(*) FROM find_partner(left(:'code_of_c', 9))) = 0, 'whoever has the code finds the partner');
SELECT t.ok((SELECT string_agg(name, ', ') FROM known_partners()) = 'Operator A', 'partners of before are known');
INSERT INTO work_item (id, organisation_id, component_instance_id, kind) VALUES ('77777777-0000-7000-8000-0000000000aa', :'B', :'bat', 'TEST_DUE');
SELECT t.refused(format('SELECT transfer_part(gen_random_uuid(), %L, gen_random_uuid(), %L, clock_timestamp(), ''x'')', :'bat', :'B'), 'does not exist', 'a battery cannot go to nobody');
SELECT t.refused(format('SELECT transfer_part(gen_random_uuid(), %L, %L, %L, clock_timestamp(), ''x'')', :'bat', :'B', :'B'), 'there already', 'or to where it is');
SELECT transfer_part(gen_random_uuid(), :'bat', :'C', :'C', clock_timestamp(), 'sold on');
SELECT t.ok((SELECT revoked_at IS NOT NULL AND revoked_by = :'bob' FROM access_grant WHERE id = '88888888-0000-7000-8000-000000000001') AND (SELECT status = 'DISMISSED' AND closed_note LIKE '%another organisation%' FROM work_item WHERE id = '77777777-0000-7000-8000-0000000000aa'),
    'with the sale, the permissions of the old owner and his to-dos end');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.ok((SELECT count(*) FROM my_parts() p WHERE p = :'bat') = 0, 'and the guest of the old owner sees it no more');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT transfer_part(gen_random_uuid(), :'bat', :'B', :'B', clock_timestamp(), 'and back, for the checks below');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT count(*) FROM component_type WHERE id = :'own') + (SELECT count(*) FROM battery_model WHERE component_type_id = :'own') + (SELECT count(*) FROM battery_model_source WHERE component_type_id = :'own')
    + (SELECT count(*) FROM battery_model_history) = 0 AND (SELECT count(*) FROM battery_model WHERE component_type_id = :'btype') = 1, 'a model of another organisation does not exist here, the shared list does');
SELECT t.refused(format('INSERT INTO component_instance (id, public_code, component_type_id, status, created_at) VALUES (gen_random_uuid(), ''C-9'', %L, ''AVAILABLE'', now())', :'own'), 'row-level security', 'nobody registers a part of a model that they cannot see');
INSERT INTO component_type (id, type_code, name, category, organisation_id) VALUES (gen_random_uuid(), 'HX-90', 'Our own HX-90', 'BATTERY', :'C');
SELECT t.ok(true, 'two organisations may enter the same model');
COMMIT;
-- The model goes along with the part.
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
INSERT INTO component_instance (id, public_code, component_type_id, status, created_at) VALUES ('e0000000-0000-7000-8000-000000000019', 'B-19', :'own', 'AVAILABLE', now() - interval '1 day');
INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, component_instance_id, purpose, valid_to, granted_by) VALUES (gen_random_uuid(), :'B', :'C', 'e0000000-0000-7000-8000-000000000019', 'recycling', now() + interval '1 day', :'bob');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT mass_kg = 14.8 FROM battery_model WHERE component_type_id = :'own') AND (SELECT count(*) FROM battery_model_source WHERE component_type_id = :'own') = 4, 'whoever may see a part reads its model with all sources');
UPDATE battery_model SET mass_kg = 1 WHERE component_type_id = :'own';
SELECT t.ok((SELECT mass_kg = 14.8 FROM battery_model WHERE component_type_id = :'own'), 'but does not change it');
COMMIT;

-- 7b. Protocols are trusted by one organisation at a time, and files belong to the sealed test (V10)
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO protocol_activation (organisation_id, protocol_code, protocol_version, reviewed_by, reviewed_on, activated_by) VALUES (:'A', 'CAP-TEST', '0.1', 'Dr. Test', '2026-01-05', :'ann');
SELECT t.refused($q$INSERT INTO protocol_activation (organisation_id, protocol_code, protocol_version, reviewed_by, reviewed_on, activated_by) VALUES ('b0000000-0000-7000-8000-000000000001', 'CAP-TEST', '0.1', 'Dr. Test', '2026-01-05', 'a0000000-0000-7000-8000-0000000000aa')$q$, 'row-level security', 'nobody switches a protocol on for somebody else');
SELECT t.refused($q$UPDATE protocol_activation SET reviewed_by = 'Somebody else'$q$, 'permission denied', 'the name of the expert cannot be changed');
COMMIT;
SELECT t.refused($q$DELETE FROM protocol_activation$q$, 'keeps history', 'not even by the administrator');
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.ok((SELECT count(*) FROM protocol_activation) = 0, 'and the others do not even see it');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT count(*) FROM custody_of_part(:'bat')) = 0, 'a stranger cannot ask who owns a part');
COMMIT;
SELECT t.refused($q$INSERT INTO evidence_file (evidence_id, file_id, role) SELECT e.id, f.id, 'OTHER' FROM evidence e, stored_file f WHERE NOT EXISTS (SELECT 1 FROM evidence_file x WHERE x.evidence_id = e.id AND x.file_id = f.id) LIMIT 1$q$, 'complete', 'no file is added to a test after it was sealed');

-- 7c. Files belong to somebody and to something (V17)
\set fbat 'e0000000-0000-7000-8000-0000000000f1'
\set fown '0199b3d1-0000-7000-8000-0000000001f1'
UPDATE stored_file SET scan_status = 'CLEAN';
INSERT INTO component_type (id, type_code, name, category, manufacturer, manufacturer_part_number, organisation_id) VALUES (:'fown', 'F-1', 'Model of A', 'BATTERY', 'Halden', 'F-1', :'A');
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO component_instance (id, public_code, component_type_id, serial_number, status, created_at) VALUES (:'fbat', 'BAT-F', :'fown', 'S-F', 'AVAILABLE', now() - interval '9 days');
INSERT INTO component_installation (id, drone_id, component_instance_id, slot_code, valid_from, installed_lifecycle_version) SELECT gen_random_uuid(), 'd0000000-0000-7000-8000-000000000002', :'fbat', 'BATTERY_PRIMARY', now() - interval '8 days', 1
 WHERE NOT EXISTS (SELECT 1 FROM component_installation WHERE drone_id = 'd0000000-0000-7000-8000-000000000002' AND slot_code = 'BATTERY_PRIMARY' AND valid_to IS NULL);
INSERT INTO stored_file (id, organisation_id, sha256, size_bytes, media_type, original_name, storage_key, uploaded_by, keep_until) SELECT ('55555555-0000-7000-8000-0000000000f' || n)::uuid, :'A', :hash, 100, 'image/jpeg', 'photo.jpg', gen_random_uuid(), :'ann', current_date + 365 FROM generate_series(1, 5) n;
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, recorded_by, idempotency_key, request_sha256) VALUES
    ('11111111-0000-7000-8000-0000000000f1', :'fbat', 'INSPECTION', 'MEASURED', 'ON_SHELF', now() - interval '1 day', :'A', 'f0000000-0000-7000-8000-00000000000a', :'ann', 'f1', :hash);
INSERT INTO evidence_file (evidence_id, file_id, role) VALUES ('11111111-0000-7000-8000-0000000000f1', '55555555-0000-7000-8000-0000000000f1', 'PHOTO'), ('11111111-0000-7000-8000-0000000000f1', '55555555-0000-7000-8000-0000000000f2', 'PHOTO');
SELECT t.refused($q$INSERT INTO evidence_file (evidence_id, file_id, role) VALUES ('11111111-0000-7000-8000-0000000000f1', '55555555-0000-7000-8000-000000000002', 'OTHER')$q$, 'row-level security', 'nobody uses the file of another organisation');
SELECT t.refused($q$UPDATE stored_file SET scan_status = 'CLEAN'$q$, 'permission denied', 'the program cannot say that a waiting file is clean');
SELECT t.refused($q$SELECT * FROM files_waiting(10)$q$, 'permission denied', 'nor ask for the files of everybody');
INSERT INTO model_document (component_type_id, file_id, kind, access_level, added_by) VALUES (:'fown', '55555555-0000-7000-8000-0000000000f3', 'DISMANTLING', 'LEGITIMATE_INTEREST', :'ann'), (:'fown', '55555555-0000-7000-8000-0000000000f4', 'TEST_REPORT', 'AUTHORITY', :'ann');
SELECT t.refused(format('INSERT INTO model_document (component_type_id, file_id, kind, access_level, added_by) VALUES (%L, ''55555555-0000-7000-8000-0000000000f3'', ''OTHER'', ''PUBLIC'', %L)', :'btype', :'ann'), 'row-level security', 'a model that comes with AERIS gets no documents from anybody');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.ok((SELECT count(*) FROM stored_file) = 6, 'whoever uploads a file sees it');
SELECT t.act(:'A', :'eve');
SELECT t.ok((SELECT count(*) FROM evidence WHERE component_instance_id = :'fbat') + (SELECT count(*) FROM my_parts() p WHERE p = :'fbat') = 0 AND (SELECT count(*) FROM stored_file WHERE original_name = 'photo.jpg' AND id::text ~ 'f[125]$') = 0, 'a technician of another fleet sees neither the tests nor the photos of a battery, nor what others have just uploaded');
SELECT t.refused(format('INSERT INTO model_document (component_type_id, file_id, kind, access_level, added_by) VALUES (%L, ''55555555-0000-7000-8000-0000000000f5'', ''OTHER'', ''PUBLIC'', %L)', :'fown', :'eve'), 'row-level security', 'a technician adds no documents to a model');
SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT count(*) FROM stored_file) + (SELECT count(*) FROM model_document) + (SELECT count(*) FROM evidence_file) = 0, 'a stranger sees no file and no document');
COMMIT;
UPDATE part_custody SET valid_to = now() WHERE component_instance_id = :'fbat' AND valid_to IS NULL;
INSERT INTO part_custody (id, component_instance_id, owner_organisation_id, holder_organisation_id, valid_from) VALUES (gen_random_uuid(), :'fbat', :'A', :'B', now());
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.ok((SELECT count(*) FROM stored_file f JOIN evidence_file x ON x.file_id = f.id WHERE x.evidence_id = '11111111-0000-7000-8000-0000000000f1') = 2, 'whoever has the battery in hand sees its photos');
SELECT t.ok((SELECT string_agg(kind, ',') FROM model_document WHERE component_type_id = :'fown') = 'DISMANTLING' AND NOT EXISTS (SELECT 1 FROM stored_file WHERE id = '55555555-0000-7000-8000-0000000000f4'), 'and how to take it apart, but not the reports for authorities');
UPDATE model_document SET removed_at = now(), removed_by = :'bob' WHERE component_type_id = :'fown';
SELECT t.ok((SELECT count(*) FROM model_document WHERE component_type_id = :'fown' AND removed_at IS NULL) = 1, 'nobody else takes a document away');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
UPDATE model_document SET removed_at = now(), removed_by = :'ann' WHERE kind = 'DISMANTLING' AND component_type_id = :'fown';
SELECT t.act(:'B', :'bob');
SELECT t.ok(NOT EXISTS (SELECT 1 FROM stored_file WHERE id = '55555555-0000-7000-8000-0000000000f3'), 'a document that was taken away is gone for everybody else');
COMMIT;
GRANT USAGE ON SCHEMA t TO aeris_retention; GRANT ALL ON SEQUENCE t.n TO aeris_retention; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO aeris_retention;
UPDATE work_item SET status = 'DONE', closed_at = now() WHERE kind = 'FILE_BLOCKED';
BEGIN; SET LOCAL ROLE aeris_retention;
SELECT t.ok((SELECT count(*) FROM files_waiting(10)) = 5, 'files wait until the scanner has seen them');
SELECT file_was_checked('55555555-0000-7000-8000-0000000000f1', true), file_was_checked('55555555-0000-7000-8000-0000000000f2', false), file_was_checked('55555555-0000-7000-8000-0000000000f5', false), file_was_checked('55555555-0000-7000-8000-0000000000f2', true);
SELECT t.refused($q$SELECT file_was_removed('55555555-0000-7000-8000-0000000000f1', 'by mistake')$q$, 'belongs to something', 'the clean-up never takes a file away that belongs to a test');
SELECT t.refused('SELECT * FROM stored_file', 'permission denied', 'the user of the jobs reads no names of files');
SELECT t.ok((SELECT count(*) FROM generate_series(0, 29) g, LATERAL files_slice(g, 30)) = (SELECT count(*) FROM files_slice(0, 1)) AND (SELECT count(*) FROM files_slice(0, 1)) >= 2, 'thirty nights read every file once');
SELECT file_is_broken('55555555-0000-7000-8000-0000000000f1', 'the content was changed'), file_is_broken('55555555-0000-7000-8000-0000000000f1', 'the content was changed');
SELECT t.ok((SELECT count(*) FROM history_alarm WHERE problem = 'the content was changed' AND asset_id = :'fbat') = 1, 'a changed file is a finding at its battery, once');
COMMIT;
DELETE FROM history_alarm;
SELECT t.ok((SELECT string_agg(scan_status || (removed_at IS NOT NULL), ',' ORDER BY id) FROM stored_file WHERE id::text ~ 'f[125]$') = 'CLEANfalse,BLOCKEDtrue,BLOCKEDtrue', 'a blocked file is taken away and stays blocked');
SELECT t.ok((SELECT count(*) FROM work_item WHERE kind = 'FILE_BLOCKED' AND status = 'OPEN' AND component_instance_id = :'fbat' AND organisation_id = :'A' AND assigned_to = :'ann') = 1, 'and whoever uploaded it hears about it');
SELECT t.refused($q$INSERT INTO import_batch (id, organisation_id, source_id, file_id, adapter, adapter_version, started_by) VALUES (gen_random_uuid(), 'a0000000-0000-7000-8000-000000000001', 'f0000000-0000-7000-8000-00000000000a', '55555555-0000-7000-8000-0000000000f5', 'bench-csv', '1', 'a0000000-0000-7000-8000-0000000000aa')$q$, 'not there any more', 'nobody uses a file that is gone');
DELETE FROM work_item WHERE kind = 'FILE_BLOCKED';

-- 7d. Why somebody decided, why not something else, and what is to do (V19)
\set dbat 'e0000000-0000-7000-8000-0000000000d1'
\set d1 '77777777-0000-7000-8000-0000000000d1'
\set l1 '99999999-0000-7000-8000-0000000000d1'
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO component_instance (id, public_code, component_type_id, serial_number, status, created_at) VALUES (:'dbat', 'BAT-D', :'btype', 'S-D', 'AVAILABLE', now() - interval '9 days');
INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, component_instance_id, can_add_evidence, purpose, valid_to, granted_by) VALUES (gen_random_uuid(), :'A', :'B', :'dbat', true, 'Yearly test', now() + interval '1 day', :'ann');
INSERT INTO decision (id, component_instance_id, route, reason, organisation_id, decided_by) VALUES (:'d1', :'dbat', 'REPAIR', 'One weak cell', :'A', :'ann');
INSERT INTO decision_basis (id, component_instance_id, others, known) VALUES (:'d1', :'dbat', '[{"route": "RECYCLE", "whyNot": "The other cells are good"}]', '{"part": "BAT-D"}');
INSERT INTO decision_outcome (id, decision_id, outcome, note, money_saved, currency, recorded_by) VALUES (gen_random_uuid(), :'d1', 'AS_EXPECTED', 'Sold it for a good price', 100, 'EUR', :'ann');
SELECT t.refused(format('INSERT INTO decision_basis (id, component_instance_id, others, known) VALUES (%L, %L, ''[]'', ''{}'')', :'d1', :'dbat'), 'duplicate key', 'what was known is written once');
SELECT t.refused('UPDATE decision_basis SET others = ''[]''', 'permission denied', 'and nobody takes back what else was possible');
SELECT t.act(:'A', :'eve');
SELECT t.refused(format('INSERT INTO decision_basis (id, component_instance_id, others, known) VALUES (%L, %L, ''[]'', ''{}'')', '77777777-0000-7000-8000-000000000001', :'bat'), 'row-level security', 'nobody writes afterwards what somebody else has known');
COMMIT;
SELECT t.refused('DELETE FROM decision_basis', 'keeps history', 'not even the administrator removes it');
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.ok((SELECT count(*) FROM my_parts() p WHERE p = :'dbat') = 1 AND (SELECT count(*) FROM decision WHERE id = :'d1') + (SELECT count(*) FROM decision_basis) + (SELECT count(*) FROM decision_outcome WHERE decision_id = :'d1') + (SELECT count(*) FROM decision_opinion) = 0,
    'a shop with a permission tests the battery and does not read what the owner decided');
SELECT t.refused(format('INSERT INTO decision_opinion (id, decision_id, component_instance_id, opinion, organisation_id, written_by) VALUES (gen_random_uuid(), %L, %L, ''Nonsense'', %L, %L)', :'d1', :'dbat', :'B', :'bob'), 'row-level security', 'and it writes no opinion about it');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'eve');
SELECT t.refused(format('INSERT INTO decision_opinion (id, decision_id, component_instance_id, opinion, organisation_id, written_by) VALUES (gen_random_uuid(), %L, %L, ''Nonsense'', %L, %L)', :'d1', :'dbat', :'A', :'ann'), 'row-level security', 'nobody writes an opinion in the name of somebody else');
SELECT t.refused(format('INSERT INTO decision_opinion (id, decision_id, component_instance_id, opinion, organisation_id, written_by) VALUES (gen_random_uuid(), %L, %L, ''Nonsense'', %L, %L)', :'d1', :'bat', :'A', :'eve'), 'row-level security', 'or puts it next to another battery');
INSERT INTO decision_opinion (id, decision_id, component_instance_id, route, opinion, organisation_id, written_by) VALUES (gen_random_uuid(), :'d1', :'dbat', 'RECYCLE', 'The shell is dented', :'A', :'eve');
SELECT t.refused($q$UPDATE decision_opinion SET opinion = 'Fine'$q$, 'permission denied', 'an opinion stays as it was written');
COMMIT;
SELECT t.ok(NOT EXISTS (SELECT 1 FROM check_history(:'dbat')) AND (SELECT count(DISTINCT table_name) FROM history_seal WHERE asset_id = :'dbat' AND table_name LIKE 'decision%') = 4, 'the decision, what was known, the opinion and the outcome are sealed');
BEGIN; SET LOCAL session_replication_role = replica;
UPDATE decision_basis SET others = '[]' WHERE id = :'d1';
SELECT t.ok((SELECT string_agg(table_name || ': ' || problem, ',') FROM check_history(:'dbat')) = 'decision_basis: the record was changed', 'whoever makes a decision look as if nothing else had been possible is found out');
ROLLBACK;
BEGIN; SET LOCAL session_replication_role = replica;
INSERT INTO decision_opinion (id, decision_id, component_instance_id, opinion, organisation_id, written_by) VALUES (gen_random_uuid(), :'d1', :'dbat', 'I always said so', :'A', :'ann');
SELECT t.ok((SELECT string_agg(table_name || ': ' || problem, ',') FROM check_history(:'dbat')) = 'decision_opinion: the record has no seal', 'and so is an opinion that somebody slipped in later');
ROLLBACK;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT transfer_part(gen_random_uuid(), :'dbat', :'C', :'C', clock_timestamp(), 'sold'); COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT string_agg(reason, ',') FROM decision WHERE component_instance_id = :'dbat') = 'One weak cell' AND (SELECT count(*) FROM decision_basis) + (SELECT count(*) FROM decision_outcome) + (SELECT count(*) FROM decision_opinion) = 0,
    'the buyer reads what was decided and why, and not what the seller got for it or thought of it');
SELECT t.refused(format('INSERT INTO decision_outcome (id, decision_id, outcome, recorded_by) VALUES (gen_random_uuid(), %L, ''WORSE'', %L)', :'d1', :'cat'), 'row-level security', 'and does not judge the decision of the seller');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.ok((SELECT count(*) FROM decision d JOIN decision_basis b USING (id) JOIN decision_outcome o ON o.decision_id = d.id JOIN decision_opinion p ON p.decision_id = d.id WHERE d.id = :'d1') = 1, 'the seller keeps all of it');
-- The same slip again
INSERT INTO lesson (id, organisation_id, source_id, slip, since) VALUES (:'l1', :'A', 'f0000000-0000-7000-8000-00000000000a', 'The decimal point was wrong', now());
SELECT t.refused(format('INSERT INTO lesson (id, organisation_id, source_id, slip, since) VALUES (gen_random_uuid(), %L, ''f0000000-0000-7000-8000-00000000000a'', ''the decimal point was WRONG'', now())', :'A'), 'uq_lesson_open', 'one question for one slip at a time');
SELECT t.refused(format('INSERT INTO lesson (id, organisation_id, slip, since) VALUES (gen_random_uuid(), %L, ''Something'', now())', :'A'), 'check constraint', 'a slip has a device or a person');
SELECT t.refused($q$UPDATE lesson SET cause = 'It was dark'$q$, 'check constraint', 'a cause without what was changed is no answer');
SELECT t.refused(format('UPDATE lesson SET cause = ''It was dark'', change = ''A lamp'', answered_by = %L, answered_at = now()', :'eve'), 'row-level security', 'nobody answers in the name of somebody else');
SELECT t.refused($q$UPDATE lesson SET slip = 'Nothing'$q$, 'permission denied', 'the slip stays as it was');
INSERT INTO work_item (id, organisation_id, kind, lesson_id) VALUES (gen_random_uuid(), :'A', 'SAME_SLIP', :'l1');
SELECT t.refused(format('INSERT INTO work_item (id, organisation_id, kind, lesson_id) VALUES (gen_random_uuid(), %L, ''SAME_SLIP'', %L)', :'A', :'l1'), 'uq_work_item_lesson', 'and there is one to-do for it');
SELECT t.refused(format('INSERT INTO work_item (id, organisation_id, kind, component_instance_id, lesson_id) VALUES (gen_random_uuid(), %L, ''TEST_DUE'', %L, %L)', :'A', :'bat2', :'l1'), 'about_one_thing', 'a to-do is about one thing');
SELECT t.refused(format('INSERT INTO work_item (id, organisation_id, kind) VALUES (gen_random_uuid(), %L, ''TEST_DUE'')', :'A'), 'about_one_thing', 'and not about nothing');
UPDATE lesson SET cause = 'It was dark', change = 'A lamp', answered_by = :'ann', answered_at = now() WHERE id = :'l1';
SELECT t.refused($q$UPDATE lesson SET change = 'Two lamps'$q$, 'never changed', 'what was learned is not rewritten');
INSERT INTO lesson (id, organisation_id, source_id, slip, since, earlier_lesson_id) VALUES (gen_random_uuid(), :'A', 'f0000000-0000-7000-8000-00000000000a', 'The decimal point was wrong', now(), :'l1');
SELECT t.ok(true, 'when it comes back, the next question points at the first answer');
COMMIT;
SELECT t.refused('DELETE FROM lesson', 'never changed', 'and nobody forgets it');
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT count(*) FROM lesson) + (SELECT count(*) FROM work_item) = 0, 'the slips and the to-dos of others are nobody''s business');
COMMIT;
INSERT INTO work_item (id, organisation_id, component_instance_id, kind) VALUES (gen_random_uuid(), :'A', :'fbat', 'TEST_DUE');
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.ok(EXISTS (SELECT 1 FROM work_item WHERE component_instance_id = :'fbat' AND kind = 'TEST_DUE'), 'the owner sees every to-do');
SELECT t.act(:'A', :'eve');
SELECT t.ok(NOT EXISTS (SELECT 1 FROM work_item WHERE component_instance_id = :'fbat'), 'a technician of another fleet has nothing to do with this one');
COMMIT;

-- 7e. Files with many tests: looked at, added, taken back (V20)
\set i1 'bbbbbbbb-0000-7000-8000-000000000001'
\set i2 'bbbbbbbb-0000-7000-8000-000000000002'
\set ibat 'e0000000-0000-7000-8000-0000000000e1'
\set benchA 'f0000000-0000-7000-8000-00000000000a'
INSERT INTO stored_file (id, organisation_id, sha256, size_bytes, media_type, original_name, storage_key, uploaded_by, keep_until)
SELECT ('55555555-0000-7000-8000-0000000000e' || n)::uuid, :'A', :hash, 100, 'text/csv', 'tests-' || n || '.csv', gen_random_uuid(), CASE n WHEN 2 THEN :'eve' ELSE :'ann' END::uuid, current_date + 365 FROM generate_series(1, 2) n;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO component_instance (id, public_code, component_type_id, serial_number, status, created_at) VALUES (:'ibat', 'BAT-I', :'btype', 'S-I', 'AVAILABLE', now() - interval '9 days');
INSERT INTO import_batch (id, organisation_id, source_id, file_id, adapter, adapter_version, started_by) VALUES (:'i1', :'A', :'benchA', '55555555-0000-7000-8000-0000000000e1', 'bench-csv', '1', :'ann');
SELECT t.refused(format('INSERT INTO import_batch (id, organisation_id, source_id, file_id, adapter, adapter_version, started_by) VALUES (gen_random_uuid(), %L, %L, ''55555555-0000-7000-8000-0000000000e1'', ''bench-csv'', ''1'', %L)', :'A', :'benchA', :'eve'), 'row-level security', 'nobody loads a file in the name of somebody else');
SELECT t.refused(format('INSERT INTO import_batch (id, organisation_id, source_id, file_id, adapter, adapter_version, started_by) VALUES (gen_random_uuid(), %L, %L, ''55555555-0000-7000-8000-000000000002'', ''bench-csv'', ''1'', %L)', :'A', :'benchA', :'ann'), 'row-level security', 'or the file of another organisation');
SELECT t.refused(format('UPDATE import_batch SET status = ''DONE'' WHERE id = %L', :'i1'), 'row-level security', 'a file is not added by nobody');
SELECT t.refused(format('UPDATE import_batch SET status = ''TAKEN_BACK'', taken_back_at = now(), taken_back_by = %L, taken_back_reason = ''Wrong'' WHERE id = %L', :'ann', :'i1'), 'stays as it was', 'a preview cannot be taken back');
INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, recorded_by, idempotency_key, request_sha256)
SELECT ('11111111-0000-7000-8000-0000000000e' || n)::uuid, :'ibat', 'RESISTANCE_TEST', 'MEASURED', 'ON_BENCH', now() - n * interval '1 day', :'A', :'benchA', :'ann', 'import-' || n, :hash FROM generate_series(1, 3) n;
INSERT INTO evidence_import (evidence_id, import_batch_id, row_number) SELECT ('11111111-0000-7000-8000-0000000000e' || n)::uuid, :'i1', n + 1 FROM generate_series(1, 3) n;
SELECT t.refused(format('INSERT INTO evidence_import (evidence_id, import_batch_id, row_number) VALUES (%L, %L, 9)', '11111111-0000-7000-8000-0000000000e1', :'i1'), 'duplicate key', 'a test comes from one row');
UPDATE import_batch SET status = 'DONE', rows_read = 3, rows_added = 3, finished_at = clock_timestamp(), finished_by = :'ann' WHERE id = :'i1';
SELECT t.refused(format('UPDATE import_batch SET rows_added = 2, rows_refused = 1 WHERE id = %L', :'i1'), 'stays as it was', 'what came out of a file is not changed afterwards');
SELECT t.refused(format('UPDATE import_batch SET status = ''PREVIEW'', finished_at = NULL, finished_by = NULL WHERE id = %L', :'i1'), 'stays as it was', 'and it never becomes a preview again');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'eve');
INSERT INTO import_batch (id, organisation_id, source_id, file_id, adapter, adapter_version, started_by, started_at) VALUES (:'i2', :'A', :'benchA', '55555555-0000-7000-8000-0000000000e2', 'bench-csv', '1', :'eve', now() - interval '8 days');
SELECT t.ok((SELECT string_agg(id::text, ',') FROM import_batch) = :'i2' AND (SELECT count(*) FROM evidence_import) = 0, 'a technician who is limited to a fleet sees only the own files');
SELECT t.ok((SELECT count(*) FROM stored_file WHERE original_name LIKE 'tests-%') = 1, 'and cannot open those of others');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT count(*) FROM import_batch) + (SELECT count(*) FROM evidence_import) + (SELECT count(*) FROM import_refusal) + (SELECT count(*) FROM tests_gone_with_a_file()) = 0, 'another organisation sees nothing of it');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.ok((SELECT count(*) FROM import_batch) = 2 AND (SELECT count(*) FROM stored_file WHERE original_name LIKE 'tests-%') = 2, 'whoever sees every battery sees every file');
INSERT INTO evidence_withdrawal (id, evidence_id, component_instance_id, reason, organisation_id, withdrawn_by) VALUES (gen_random_uuid(), '11111111-0000-7000-8000-0000000000e1', :'ibat', 'Wrong battery', :'A', :'ann');
SELECT t.ok((SELECT count(*) FROM tests_gone_with_a_file()) = 0, 'a test that somebody took back alone did not go with its file');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
UPDATE import_batch SET status = 'TAKEN_BACK', taken_back_at = clock_timestamp(), taken_back_by = :'ann', taken_back_reason = 'Wrong file' WHERE id = :'i1';
INSERT INTO evidence_withdrawal (id, evidence_id, component_instance_id, reason, organisation_id, withdrawn_by) VALUES (gen_random_uuid(), '11111111-0000-7000-8000-0000000000e2', :'ibat', 'Import taken back: Wrong file', :'A', :'ann');
SELECT t.ok((SELECT string_agg(t::text, ',') FROM tests_gone_with_a_file() t) = '11111111-0000-7000-8000-0000000000e2', 'only those that went at the same moment did');
SELECT t.refused(format('UPDATE import_batch SET taken_back_reason = ''Nothing was wrong'' WHERE id = %L', :'i1'), 'stays as it was', 'and the reason is not rewritten');
SELECT t.refused('DELETE FROM import_batch', 'permission denied', 'nobody removes a file from the list');
COMMIT;
SELECT t.ok(NOT EXISTS (SELECT 1 FROM check_history(:'ibat')), 'the seals of the battery are whole');

-- 7f. Labels: one that works, a new one when it is lost, and what a stranger may read (V21)
\set old 'AAAAAAAAAAAAAAAAAAAAAAAAAA'
\set new 'BBBBBBBBBBBBBBBBBBBBBBBBBB'
\set doc '55555555-0000-7000-8000-0000000001f1'
\set secret '55555555-0000-7000-8000-0000000001f2'
\set unchecked '55555555-0000-7000-8000-0000000001f3'
INSERT INTO stored_file (id, organisation_id, sha256, size_bytes, media_type, original_name, storage_key, uploaded_by, keep_until, scan_status)
SELECT f.id::uuid, :'A', :hash, 100, 'application/pdf', f.name, gen_random_uuid(), :'ann', current_date + 365, f.state FROM (VALUES (:'doc', 'conformity.pdf', 'CLEAN'), (:'secret', 'report.pdf', 'CLEAN'), (:'unchecked', 'waste.pdf', 'WAITING')) AS f (id, name, state);
INSERT INTO model_document (component_type_id, file_id, kind, access_level, added_by) VALUES (:'btype', :'doc', 'DECLARATION_OF_CONFORMITY', 'PUBLIC', :'ann'), (:'btype', :'secret', 'TEST_REPORT', 'AUTHORITY', :'ann'), (:'btype', :'unchecked', 'WASTE_INFORMATION', 'PUBLIC', :'ann');
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
INSERT INTO part_label (token, component_instance_id, created_by) VALUES (:'old', :'ibat', :'ann');
SELECT t.refused(format('INSERT INTO part_label (token, component_instance_id, created_by) VALUES (%L, %L, %L)', :'new', :'ibat', :'ann'), 'one_label_works', 'a battery has one label that works');
SELECT t.refused($q$UPDATE part_label SET token = 'CCCCCCCCCCCCCCCCCCCCCCCCCC' WHERE token = 'AAAAAAAAAAAAAAAAAAAAAAAAAA'$q$, 'permission denied', 'nobody gives a label another code');
SELECT t.refused($q$UPDATE part_label SET voided_at = now() WHERE token = 'AAAAAAAAAAAAAAAAAAAAAAAAAA'$q$, 'check constraint', 'a label does not end without a person and a reason');
SELECT t.refused($q$DELETE FROM part_label$q$, 'permission denied', 'nobody removes one');
INSERT INTO access_grant (id, component_instance_id, grantor_organisation_id, grantee_organisation_id, purpose, can_add_evidence, valid_from, valid_to, granted_by)
VALUES ('aaaaaaaa-0000-7000-8000-0000000000f1', :'ibat', :'A', :'C', 'Repair', true, now(), now() + interval '5 days', :'ann');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT count(*) FROM part_label WHERE token = :'old') = 1, 'a guest who may test a battery finds it by its label');
UPDATE part_label SET voided_at = now(), voided_by = :'cat', void_reason = 'Lost' WHERE token = :'old';
COMMIT;
SELECT t.ok((SELECT voided_at IS NULL FROM part_label WHERE token = :'old'), 'but does not cancel it');
BEGIN; SET LOCAL ROLE aeris_app;
SELECT t.ok(public_passport(:'old') #>> '{documents,0,name}' = 'conformity.pdf' AND jsonb_array_length(public_passport(:'old') -> 'documents') = 1, 'a stranger learns of the public documents, and not of a report for authorities or of an unchecked file');
SELECT t.ok((SELECT string_agg(original_name, ',') FROM public_document(:'old', :'doc')) = 'conformity.pdf' AND NOT EXISTS (SELECT 1 FROM public_document(:'old', :'secret')) AND NOT EXISTS (SELECT 1 FROM public_document(:'old', :'unchecked')), 'and opens only these');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
UPDATE part_label SET voided_at = clock_timestamp(), voided_by = :'ann', void_reason = 'Lost' WHERE token = :'old';
INSERT INTO part_label (token, component_instance_id, created_by) VALUES (:'new', :'ibat', :'ann');
SELECT t.refused($q$UPDATE part_label SET voided_at = NULL, voided_by = NULL, void_reason = NULL WHERE token = 'AAAAAAAAAAAAAAAAAAAAAAAAAA'$q$, 'ends once', 'a cancelled label never works again');
COMMIT;
SELECT t.ok(public_passport(:'old') IS NULL AND NOT EXISTS (SELECT 1 FROM public_document(:'old', :'doc')) AND public_passport(:'new') IS NOT NULL, 'the old label opens nothing, the new one does');
SELECT t.ok(NOT EXISTS (SELECT 1 FROM check_history(:'ibat')) AND (SELECT count(*) FROM history_seal WHERE asset_id = :'ibat' AND table_name = 'part_label') = 1, 'that the label was replaced is sealed');

-- 7g. Whoever puts a part into a drone has both in hand (V22)
\set cdrone 'd0000000-0000-7000-8000-0000000000c1'
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at) VALUES (:'cdrone', '0199b3d1-0000-7000-8000-000000000001', 'CAT-1', 'CAT-SN-1', 'ACTIVE', 1, now() - interval '9 days');
SELECT t.ok(EXISTS (SELECT 1 FROM component_instance WHERE id = :'ibat'), 'a guest sees the battery');
SELECT t.refused(format('INSERT INTO component_installation (id, drone_id, component_instance_id, slot_code, valid_from, installed_lifecycle_version) VALUES (gen_random_uuid(), %L, %L, ''BATTERY_PRIMARY'', now(), 2)', :'cdrone', :'ibat'), 'row-level security', 'and cannot take it into an own drone');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.refused(format('INSERT INTO component_installation (id, drone_id, component_instance_id, slot_code, valid_from, installed_lifecycle_version) VALUES (gen_random_uuid(), %L, %L, ''BATTERY_PRIMARY'', now(), 2)', :'cdrone', :'ibat'), 'row-level security', 'the owner of the battery cannot put it into the drone of somebody else');
COMMIT;

-- 7h. The drones of an organisation: own models, own codes, and what changes about the drone itself (V23)
\set cmodel 'd1000000-0000-7000-8000-0000000000c1'
\set adrone 'd0000000-0000-7000-8000-000000000002'
\set shared '0199b3d1-0000-7000-8000-000000000001'
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
INSERT INTO product_model (id, code, name, maker, organisation_id, created_by) VALUES (:'cmodel', :'cmodel', 'Four', 'Maker', :'C', :'cat');
INSERT INTO product_slot_definition (product_model_id, slot_code, display_name, expected_category, mandatory) VALUES (:'cmodel', 'BATTERY_1', 'Battery 1', 'BATTERY', true), (:'cmodel', 'BATTERY_2', 'Battery 2', 'BATTERY', true);
SELECT t.refused(format($q$INSERT INTO product_model (id, code, name, maker, organisation_id) VALUES (gen_random_uuid(), 'x', 'four', 'MAKER', %L)$q$, :'C'), 'uq_product_model_name', 'an organisation has one model only once');
SELECT t.refused(format($q$INSERT INTO product_model (id, code, name, organisation_id) VALUES (gen_random_uuid(), 'y', 'Five', %L)$q$, :'A'), 'row-level security', 'nobody enters a model for somebody else');
INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at) VALUES ('d0000000-0000-7000-8000-0000000000c2', :'cmodel', 'A-2', 'C-SN-2', 'ACTIVE', 1, now() - interval '8 days');
SELECT t.ok(true, 'two organisations can both have a drone with the same code');
SELECT t.refused(format($q$INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at) VALUES (gen_random_uuid(), %L, 'a-2', 'C-SN-3', 'ACTIVE', 1, now())$q$, :'cmodel'), 'uq_drone_code', 'but one organisation has a code only once');
SELECT t.refused(format($q$INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at) VALUES (gen_random_uuid(), %L, 'C-3', 'c-sn-2', 'ACTIVE', 1, now())$q$, :'cmodel'), 'uq_drone_number', 'and one drone only once');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'ann');
SELECT t.ok(NOT EXISTS (SELECT 1 FROM product_model WHERE id = :'cmodel') AND NOT EXISTS (SELECT 1 FROM product_slot_definition WHERE product_model_id = :'cmodel'), 'nobody sees the models of another organisation');
SELECT t.refused(format($q$INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at) VALUES (gen_random_uuid(), %L, 'A-9', 'A-SN-9', 'ACTIVE', 1, now())$q$, :'cmodel'), 'row-level security', 'or registers a drone of one');
SELECT t.refused(format($q$INSERT INTO product_slot_definition VALUES (%L, 'BATTERY_3', 'Battery 3', 'BATTERY', true)$q$, :'cmodel'), 'row-level security', 'or gives it more places');
SELECT set_config('aeris.why', 'The old sticker fell off', true);
UPDATE drone SET public_code = 'A-22', fleet_id = 'ffff0000-0000-7000-8000-000000000001' WHERE id = :'adrone';
SELECT t.ok((SELECT string_agg(concat_ws(' ', kind, before, after, reason), ', ' ORDER BY kind) FROM drone_change WHERE drone_id = :'adrone') = 'CODE A-2 A-22 The old sticker fell off, FLEET South North The old sticker fell off', 'the database writes down what changes about a drone, with the reason');
SELECT t.refused(format($q$INSERT INTO drone_change (id, drone_id, kind) VALUES (gen_random_uuid(), %L, 'CODE')$q$, :'adrone'), 'permission denied', 'and nobody writes such a line by hand');
SELECT transfer_drone(:'adrone', :'C', now(), 'sold');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, drone_id, can_add_evidence, can_change_parts, purpose, valid_from, valid_to, granted_by)
VALUES (gen_random_uuid(), :'C', :'B', :'adrone', false, true, 'repair', clock_timestamp() - interval '1 minute', now() + interval '9 days', :'cat');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'B', :'bob');
SELECT t.refused(format($q$UPDATE drone SET public_code = 'MINE' WHERE id = %L$q$, :'adrone'), 'Only the owner', 'a guest who may change its parts does not give it another code');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'A', :'eve');
SELECT t.refused(format($q$INSERT INTO product_model (id, code, name, organisation_id) VALUES (gen_random_uuid(), 'z', 'Six', %L)$q$, :'A'), 'row-level security', 'a technician does not enter models');
SELECT t.refused(format($q$INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at) VALUES (gen_random_uuid(), %L, 'A-30', 'A-SN-30', 'REGISTERED', 1, now())$q$, :'shared'), 'row-level security', 'whoever works with one fleet does not register a drone outside of it');
INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at, fleet_id) VALUES ('d0000000-0000-7000-8000-000000000031', :'shared', 'A-31', 'A-SN-31', 'REGISTERED', 1, now(), 'ffff0000-0000-7000-8000-000000000001');
SELECT t.ok((SELECT count(*) FROM drone WHERE public_code = 'A-31') = 1, 'but inside of it');
COMMIT;
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.ok((SELECT string_agg(kind, ',') FROM drone_change WHERE drone_id = :'adrone') = 'CODE', 'the next owner reads the old code, and not the fleets of the seller');
SELECT t.ok((SELECT string_agg(public_code, ',' ORDER BY public_code) FROM drone WHERE public_code LIKE 'A-2%') = 'A-2,A-22', 'and both drones keep their codes');
INSERT INTO component_instance (id, public_code, component_type_id, status, created_at) VALUES ('e0000000-0000-7000-8000-0000000000c9', 'C-BAT-9', :'btype', 'AVAILABLE', now() - interval '3 days');
INSERT INTO component_installation (id, drone_id, component_instance_id, slot_code, valid_from, installed_lifecycle_version) VALUES (gen_random_uuid(), 'd0000000-0000-7000-8000-0000000000c2', 'e0000000-0000-7000-8000-0000000000c9', 'BATTERY_2', now() - interval '2 days', 2);
SELECT t.refused(format($q$DELETE FROM product_slot_definition WHERE product_model_id = %L AND slot_code = 'BATTERY_2'$q$, :'cmodel'), 'it stays', 'a place in which a part has been stays');
DELETE FROM product_slot_definition WHERE product_model_id = :'cmodel' AND slot_code = 'BATTERY_1';
SELECT t.ok((SELECT count(*) FROM product_slot_definition WHERE product_model_id = :'cmodel') = 1, 'an unused one can go');
COMMIT;
SELECT t.ok(NOT EXISTS (SELECT 1 FROM check_history(:'adrone')) AND NOT EXISTS (SELECT 1 FROM check_history('d0000000-0000-7000-8000-000000000031')), 'the history of a drone is whole after all of this');
BEGIN; ALTER TABLE drone DISABLE TRIGGER USER; UPDATE drone SET serial_number = 'FORGED' WHERE id = :'adrone';
SELECT t.ok(EXISTS (SELECT 1 FROM check_history(:'adrone') WHERE table_name = 'drone'), 'a forged number of a drone is found, also when somebody switches the rules off');
ROLLBACK;

-- 8. The backend user cannot change the rules
BEGIN; SET LOCAL ROLE aeris_app; SELECT t.act(:'C', :'cat');
SELECT t.refused('ALTER TABLE lifecycle_event DISABLE TRIGGER ALL', 'must be owner', 'the backend cannot switch protection off');
SELECT t.refused('TRUNCATE lifecycle_event CASCADE', 'permission denied', 'the backend cannot empty a table');
SELECT t.refused('DELETE FROM drone', 'permission denied', 'the backend cannot delete a drone');
SELECT t.refused('INSERT INTO history_seal SELECT * FROM history_seal', 'permission denied', 'the backend cannot forge a seal');
SELECT t.refused('SET LOCAL session_replication_role = replica', 'permission denied', 'the backend cannot switch triggers off');
SELECT t.refused('SELECT take_history_checkpoint()', 'permission denied', 'only the clean-up job takes checkpoints');
SELECT t.refused(format('SELECT add_seal(%L, ''evidence'', gen_random_uuid())', :'bat'), 'permission denied', 'the backend cannot add a seal by hand');
SELECT t.refused('SELECT * FROM history_alarm', 'permission denied', 'the backend does not see what the nightly check found');
SELECT t.refused('SELECT * FROM web.session', 'permission denied', 'the backend cannot read website sessions');
COMMIT;
GRANT USAGE ON SCHEMA t TO aeris_retention; GRANT ALL ON SEQUENCE t.n TO aeris_retention; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO aeris_retention;
UPDATE stored_file SET uploaded_at = now() - interval '9 days';
BEGIN; SET LOCAL ROLE aeris_retention;
SELECT t.ok((SELECT count(*) FROM files_to_remove('7 days', 100)) = 3, 'the clean-up finds the files that belong to nothing');
SELECT file_was_removed('55555555-0000-7000-8000-000000000001', 'belongs to nothing');
SELECT t.ok((SELECT count(*) FROM files_to_remove('7 days', 100)) = 2, 'and each one only once');
SELECT t.ok((SELECT count(*) FROM generate_series(0, 29) g, LATERAL history_slice(g, 30) a, LATERAL check_history(a) c) = 0
    AND (SELECT count(*) FROM generate_series(0, 29) g, LATERAL history_slice(g, 30)) > 3, 'thirty nights check every history once');
UPDATE history_checkpoint SET stored_outside_at = now(), stored_outside_where = 'test';
SELECT t.refused($q$UPDATE history_checkpoint SET fingerprint = repeat('0', 64)$q$, 'permission denied', 'the clean-up job cannot change a fingerprint');
SELECT t.refused('SELECT * FROM evidence', 'permission denied', 'the clean-up job cannot read customer data');
SELECT t.refused('DELETE FROM lifecycle_event', 'permission denied', 'the clean-up job cannot delete history');
COMMIT;
-- What the night removes, and what it cannot remove.
INSERT INTO answered_request (person_id, key, operation, request_sha256, created_at) VALUES (:'ann', 'old-request', 'x', :hash, now() - interval '3 days'), (:'ann', 'new-request', 'x', :hash, now() - interval '1 day');
INSERT INTO invitation (id, organisation_id, email, role, token_sha256, invited_by, created_at, expires_at) VALUES
    (gen_random_uuid(), :'A', 'never@test.invalid', 'AUDITOR', repeat('d', 64), :'ann', now() - interval '60 days', now() - interval '53 days'),
    (gen_random_uuid(), :'A', 'soon@test.invalid', 'AUDITOR', repeat('e', 64), :'ann', now() - interval '20 days', now() - interval '13 days');
INSERT INTO simulated_flight (id, drone_id, pilot_id, took_off_at, landed_at)
SELECT gen_random_uuid(), :'drone', :'ann', now() - d.old, now() - d.old + interval '5 minutes' FROM (VALUES (interval '40 days'), (interval '20 days')) AS d (old);
INSERT INTO simulated_leg SELECT id, 1, 'LANDED', NULL, landed_at, NULL, 0, 0, 0, 0, 0, 0, 0, 0, 80, 0.1 FROM simulated_flight;
BEGIN; SET LOCAL ROLE aeris_retention;
CREATE TEMP TABLE gone AS SELECT * FROM remove_expired(100);
SELECT t.ok((SELECT string_agg(what || ' ' || removed, ', ') FROM gone WHERE removed > 0) = 'answers 1, invitations 1, previews 1, simulated flights 1', 'the night removes exactly what has expired');
SELECT t.ok((SELECT sum(removed) FROM remove_expired(100)) = 0, 'and nothing twice');
SELECT t.refused('SELECT * FROM invitation', 'permission denied', 'the night cannot read an e-mail address');
SELECT t.refused('DELETE FROM simulated_flight', 'permission denied', 'the night cannot remove a flight in any other way');
SELECT t.ok((SELECT sum(records) FROM records_per_table()) > 50, 'the night can count records without reading them');
COMMIT;
SELECT t.ok((SELECT count(*) FROM simulated_flight) = 1 AND (SELECT count(*) FROM simulated_leg) = 1, 'a recent flight stays, and the legs of the old one went with it');
SELECT t.ok((SELECT string_agg(key, ',') FROM answered_request WHERE key LIKE '%-request') = 'new-request' AND EXISTS (SELECT 1 FROM invitation WHERE email = 'soon@test.invalid'), 'what is younger stays');
GRANT USAGE ON SCHEMA t TO aeris_web; GRANT ALL ON SEQUENCE t.n TO aeris_web; GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO aeris_web;
BEGIN; SET LOCAL ROLE aeris_web;
INSERT INTO web.session (id_sha256, issuer, subject, tokens, ends_at) VALUES (:hash, 'test', 'ann', decode('00', 'hex'), now() + interval '10 hours');
SELECT t.refused('SELECT * FROM drone', 'permission denied', 'the website user sees sessions and nothing else');
SELECT t.refused($q$UPDATE web.session SET ends_at = now() + interval '30 days'$q$, 'check constraint', 'no session lives longer than a day');
COMMIT;
DO $$ BEGIN
    BEGIN UPDATE membership SET ended_at = clock_timestamp() WHERE organisation_id = 'a0000000-0000-7000-8000-000000000001'; SET CONSTRAINTS ALL IMMEDIATE;
    EXCEPTION WHEN check_violation THEN RETURN; END;
    RAISE EXCEPTION 'NOT OK: the last owner could leave'; END $$;
SELECT t.ok(true, 'an organisation cannot lose its last owner');
SELECT t.ok((SELECT fingerprint FROM history_fingerprint_at(:'moment')) = :'before', 'an old checkpoint still fits after the history went on');
SELECT t.ok((SELECT fingerprint FROM take_history_checkpoint()) <> :'before', 'every change moves the daily fingerprint');
SELECT t.ok((SELECT c.fingerprint = f.fingerprint AND c.chains = f.chains AND c.links = f.links FROM (SELECT * FROM history_checkpoint ORDER BY id DESC LIMIT 1) c, history_fingerprint_at(c.taken_at) f), 'a checkpoint can be worked out again from the seals');
-- V25 put a short way in front of every rule. Here both ways are walked by everybody in this file: owners, guests, old owners,
-- and technicians of one fleet. The short one may never open more, and never less.
CREATE TABLE t.all_parts AS SELECT id FROM component_instance;
CREATE TABLE t.all_drones AS SELECT id FROM drone;
CREATE TABLE t.all_labels AS SELECT component_instance_id AS part FROM part_label;
CREATE TABLE t.all_tests AS SELECT component_instance_id AS part, organisation_id, observed_at AS at FROM evidence;
CREATE FUNCTION t.long_ways() RETURNS TABLE (what text, seen bigint, allowed bigint) LANGUAGE sql AS $f$
    SELECT 'component_instance', (SELECT count(*) FROM component_instance), (SELECT count(*) FROM (SELECT my_parts() UNION SELECT known_parts()) x)
    UNION ALL SELECT 'drone', (SELECT count(*) FROM drone), (SELECT count(*) FROM (SELECT my_drones() UNION SELECT former_drones()) x)
    UNION ALL SELECT 'where many stand', (SELECT count(*) FROM standings_of(ARRAY(SELECT id FROM t.all_parts UNION ALL SELECT gen_random_uuid() FROM generate_series(1, 30)))), (SELECT count(*) FROM (SELECT DISTINCT my_parts()) x)
    UNION ALL SELECT 'where one stands', (SELECT count(*) FROM t.all_parts p, standings_of(ARRAY[p.id])), (SELECT count(*) FROM (SELECT DISTINCT my_parts()) x)
    UNION ALL SELECT 'my_parts_in_short', (SELECT count(*) FROM my_parts_in_short()), (SELECT count(*) FROM (SELECT DISTINCT my_parts()) x)
    UNION ALL SELECT 'part_label', (SELECT count(*) FROM part_label), (SELECT count(*) FROM t.all_labels l WHERE l.part IN (SELECT my_parts()))
    UNION ALL SELECT 'evidence', (SELECT count(*) FROM evidence), (SELECT count(*) FROM t.all_tests e WHERE e.part NOT IN (SELECT hidden_parts())
        AND (e.organisation_id = app_organisation() OR e.part IN (SELECT my_parts()) OR (e.part IN (SELECT former_parts()) AND was_my_part(e.part, e.at))))
    UNION ALL SELECT 'one part', (SELECT count(*) FROM t.all_parts p WHERE is_my_part(p.id)), (SELECT count(*) FROM t.all_parts p WHERE p.id IN (SELECT my_parts()))
    UNION ALL SELECT 'one own part', (SELECT count(*) FROM t.all_parts p WHERE is_my_part(p.id, false)), (SELECT count(*) FROM t.all_parts p WHERE p.id IN (SELECT my_own_parts()))
    UNION ALL SELECT 'one drone', (SELECT count(*) FROM t.all_drones d WHERE is_my_drone(d.id)), (SELECT count(*) FROM t.all_drones d WHERE d.id IN (SELECT my_drones()))
    UNION ALL SELECT 'different parts', 0, (SELECT count(*) FROM t.all_parts p WHERE is_my_part(p.id) <> (p.id IN (SELECT my_parts())) OR is_my_part(p.id, false) <> (p.id IN (SELECT my_own_parts())))
$f$;
GRANT SELECT ON ALL TABLES IN SCHEMA t TO aeris_app; GRANT EXECUTE ON FUNCTION t.long_ways() TO aeris_app;
CREATE TABLE t.walked (who text, what text, seen bigint, allowed bigint); GRANT INSERT ON t.walked TO aeris_app;
DO $$
DECLARE m record;
BEGIN
    FOR m IN SELECT DISTINCT organisation_id, person_id FROM membership UNION SELECT o.id, NULL FROM organisation o LOOP
        PERFORM set_config('app.organisation_id', m.organisation_id::text, true), set_config('app.person_id', coalesce(m.person_id::text, ''), true);
        SET LOCAL ROLE aeris_app;
        INSERT INTO t.walked SELECT concat_ws(' ', m.organisation_id, m.person_id), w.* FROM t.long_ways() w;
        RESET ROLE;
    END LOOP;
    PERFORM set_config('app.organisation_id', '', true), set_config('app.person_id', '', true);
END $$;
SELECT t.ok(NOT EXISTS (SELECT 1 FROM t.walked WHERE seen <> allowed), 'for everybody, the short way opens the same as the long one: ' || coalesce((SELECT string_agg(concat_ws(' ', what, seen, allowed), ', ') FROM t.walked WHERE seen <> allowed), 'no difference'));
SELECT t.ok((SELECT count(DISTINCT who) FROM t.walked) >= 10 AND (SELECT count(*) FROM t.walked WHERE seen > 0) > 50
    AND EXISTS (SELECT 1 FROM t.walked w JOIN membership m ON w.who = concat_ws(' ', m.organisation_id, m.person_id) JOIN membership_fleet f ON f.membership_id = m.id WHERE m.ended_at IS NULL AND w.seen > 0),
    'and there was something to see, also for somebody of one fleet only');
SELECT t.ok(NOT EXISTS (SELECT 1 FROM standing_now(ARRAY(SELECT id FROM component_instance)) x LEFT JOIN part_standing s ON s.component_instance_id = x.part
    WHERE s.component_instance_id IS NULL OR (s.test_id, s.tested_at, s.assessment_id, s.capacity_retention, s.cycles, s.last_test_at, s.cycles_since)
          IS DISTINCT FROM (x.test_id, x.tested_at, x.assessment_id, x.capacity_retention, x.cycles, x.last_test_at, x.cycles_since)), 'where every battery stands is what its tests say, after everything that happened here');
SELECT t.ok((SELECT count(*) FROM part_standing WHERE test_id IS NOT NULL AND assessment_id IS NOT NULL) > 0, 'and at least one of them has a result');

SELECT t.ok((SELECT string_agg(tablename, ' ' ORDER BY tablename) FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity) =
    'background_job evidence_property history_alarm history_checkpoint system_alert test_protocol uptime_day',
    'only shared lists and system logs have no row rules (a new table must be added here on purpose)');
-- What the program may change or remove, value by value, and who keeps what was there before. A new right fails here until
-- somebody has thought about it.
CREATE TABLE t.kept (what text, how text);
INSERT INTO t.kept VALUES
    ('access_grant: revoked_at revoked_by', 'a permission ends once, and another one is another row'),
    ('answered_request: answer', 'the first answer to a request that comes twice; it goes after two days'),
    ('battery_model: all', 'battery_model_history'),
    ('battery_model_source: remove', 'battery_model_history'),
    ('battery_unit: all', 'battery_unit_history'),
    ('component_installation: removed_lifecycle_version valid_to', 'what goes in comes out once'),
    ('component_instance: public_code version', 'the old code becomes a part_identifier'),
    ('component_type: manufacturer manufacturer_part_number name type_code version', 'battery_model_history, or setting_change'),
    ('drone: fleet_id lifecycle_version public_code serial_number status', 'drone_change'),
    ('evidence_source: active calibrated_until calibration_reference', 'setting_change'),
    ('fleet: name', 'setting_change'),
    ('import_batch: finished_at finished_by rows_added rows_already_known rows_read rows_refused status taken_back_at taken_back_by taken_back_reason', 'a file goes one way'),
    ('invitation: expires_at', 'an invitation ends once'),
    ('lesson: answered_at answered_by cause change', 'a lesson is answered once'),
    ('membership: ended_at ended_by', 'a membership ends once, and another role is another row'),
    ('model_document: access_level added_at added_by kind removed_at removed_by', 'the file itself says when it came, and it stays'),
    ('organisation: name partner_code', 'setting_change'),
    ('part_identifier: note status', 'part_identifier_change'),
    ('part_label: void_reason voided_at voided_by', 'a label ends once'),
    ('product_model: maker name version', 'setting_change'),
    ('product_slot_definition: display_name position, remove', 'setting_change'),
    ('simulated_flight: landed_at', 'a flight ends once'),
    ('work_item: about assigned_to closed_at closed_by closed_note due_on status', 'setting_change says who had it, it ends once, and the rest follows from the battery');
CREATE VIEW t.rights AS SELECT x.name || ': ' || concat_ws(', ', x.change, x.remove) AS what FROM (
    SELECT c.relname AS name, CASE WHEN has_table_privilege('aeris_app', c.oid, 'DELETE') THEN 'remove' END AS remove, CASE WHEN has_table_privilege('aeris_app', c.oid, 'UPDATE') THEN 'all'
           ELSE (SELECT string_agg(a.attname, ' ' ORDER BY a.attname) FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND has_column_privilege('aeris_app', c.oid, a.attnum, 'UPDATE')) END AS change
      FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace) x WHERE coalesce(x.change, x.remove) IS NOT NULL;
SELECT t.ok(d.found IS NULL, 'nothing that the program may change forgets what was there before' || coalesce('. Look at ' || d.found, ''))
  FROM (SELECT string_agg(coalesce(r.what, 'gone: ' || k.what), '; ') AS found FROM t.rights r FULL JOIN t.kept k ON k.what = r.what WHERE r.what IS NULL OR k.what IS NULL) d;
SELECT t.refused($q$UPDATE part_identifier SET value = 'SN-78'$q$, 'never changed', 'not even the owner of the database writes over a number');
SELECT t.refused($q$UPDATE part_label SET token = 'CCCCCCCCCCCCCCCCCCCCCCCCCC'$q$, 'ends once', 'or over a label');
SELECT t.refused($q$UPDATE setting_change SET after = 'x'$q$, 'history', 'or over the past of an organisation');

SELECT t.ok(NOT EXISTS (SELECT 1 FROM (SELECT string_agg(proname, ' = ' ORDER BY proname) AS same FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND prolang IN (SELECT oid FROM pg_language WHERE lanname IN ('sql', 'plpgsql'))
    GROUP BY regexp_replace(lower(prosrc), '\s+', '', 'g'), proargtypes HAVING count(*) > 1) x), 'no question to the database is written twice');
SELECT 'ALL ' || last_value || ' CHECKS PASSED' FROM t.n;
DROP SCHEMA t CASCADE;
