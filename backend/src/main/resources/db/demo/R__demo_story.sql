-- One year of "Doha Agri Drones": three fleets, twelve drones, fifty batteries, their tests, swaps and decisions.
-- Everything is made up: the people, the companies, the maker and every number. Every value is labelled SIMULATED.
-- Demo mode and tests only. It is loaded once. All days count back from that day, so the story is always fresh, and a
-- later change of this file reaches only a new demo.
CREATE OR REPLACE FUNCTION pg_temp.nr(kind integer, n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS
    $$ SELECT format('0a%s-0000-7000-8000-%s', lpad(kind::text, 6, '0'), lpad(n::text, 12, '0'))::uuid $$;
CREATE OR REPLACE FUNCTION pg_temp.ago(days integer, hour time DEFAULT '09:00') RETURNS timestamptz LANGUAGE sql STABLE AS
    $$ SELECT ((now() AT TIME ZONE 'Asia/Qatar')::date - days + hour) AT TIME ZONE 'Asia/Qatar' $$;
-- 26 random characters, like every label.
CREATE OR REPLACE FUNCTION pg_temp.token() RETURNS text LANGUAGE sql VOLATILE AS $$
    SELECT string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', 1 + get_byte(r.b, i) % 32, 1), '')
      FROM (SELECT uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid()) AS b) r, generate_series(0, 31) i WHERE i % 16 NOT IN (6, 8) AND i < 30
$$;

DO $story$
DECLARE
    doha CONSTANT uuid := pg_temp.nr(0, 1);
    shop CONSTANT uuid := pg_temp.nr(0, 2);
    solar CONSTANT uuid := pg_temp.nr(0, 3);
    khalid CONSTANT uuid := '0a000000-0000-7000-8000-0000000000a1';
    noor CONSTANT uuid := '0a000000-0000-7000-8000-0000000000a2';
    sami CONSTANT uuid := '0a000000-0000-7000-8000-0000000000a3';
    layla CONSTANT uuid := '0a000000-0000-7000-8000-0000000000a4';
    omar CONSTANT uuid := '0a000000-0000-7000-8000-0000000000a5';
    hana CONSTANT uuid := '0a000000-0000-7000-8000-0000000000a6';
    yousef CONSTANT uuid := '0a000000-0000-7000-8000-0000000000a7';
    model CONSTANT uuid := pg_temp.nr(1, 1);
    battery CONSTANT uuid := pg_temp.nr(2, 41);
    motor CONSTANT uuid := pg_temp.nr(2, 12);
    bench1 CONSTANT uuid := pg_temp.nr(3, 1);
    bench2 CONSTANT uuid := pg_temp.nr(3, 2);
    shop_bench CONSTANT uuid := pg_temp.nr(3, 9);
    rated CONSTANT numeric := 41;
BEGIN
    IF EXISTS (SELECT 1 FROM fleet WHERE organisation_id = doha) THEN RETURN; END IF;

    PERFORM set_config('app.person_id', noor::text, true);
    -- The drone model with its places, and the two part types.
    INSERT INTO product_model (id, code, maker, name, organisation_id, created_by, active, created_at) VALUES (model, 'AX-HEAVY-LIFT', 'Halden', 'AX heavy lift', doha, noor, true, pg_temp.ago(347));
    INSERT INTO product_slot_definition (product_model_id, slot_code, display_name, expected_category, mandatory) VALUES
        (model, 'BATTERY_PRIMARY', 'Battery', 'BATTERY', true), (model, 'MOTOR_1', 'Motor 1, front left', 'MOTOR', true),
        (model, 'MOTOR_2', 'Motor 2, front right', 'MOTOR', true), (model, 'MOTOR_3', 'Motor 3, back left', 'MOTOR', true),
        (model, 'MOTOR_4', 'Motor 4, back right', 'MOTOR', true);
    INSERT INTO component_type (id, type_code, name, category, manufacturer, manufacturer_part_number, description, organisation_id, created_by, created_at) VALUES
        (battery, 'HX-41', 'Halden HX-41', 'BATTERY', 'Halden', 'HX-41-14S', 'Made-up battery of the demo', doha, layla, pg_temp.ago(347)),
        (motor, 'HM-12', 'Halden HM-12', 'MOTOR', 'Halden', 'HM-12-L', 'Made-up motor of the demo', doha, layla, pg_temp.ago(347));
    INSERT INTO battery_model (component_type_id, chemistry, cells_in_series, nominal_voltage_v, minimum_voltage_v, maximum_voltage_v, rated_capacity_ah, rated_energy_wh,
                               mass_kg, maximum_discharge_a, expected_cycles)
    VALUES (battery, 'LIPO', 14, 51.8, 42, 58.8, rated, 2124, 14.7, 205, 1000);
    INSERT INTO battery_model_source (component_type_id, field, document, stated_as, source_url, retrieved_on)
    SELECT battery, s.field, s.document, s.stated_as, 'https://halden.example/hx-41.pdf', (pg_temp.ago(347))::date FROM (VALUES
        ('chemistry', 'Data sheet, page 1', 'Lithium polymer'), ('cellsInSeries', 'Data sheet, page 1', '14S'),
        ('nominalVoltageV', 'Data sheet, page 2', '51.8 V (14S)'), ('minimumVoltageV', 'Data sheet, page 2', 'Cut-off voltage 42.0 V'),
        ('maximumVoltageV', 'Data sheet, page 3', 'Charge voltage 58.8 V'), ('ratedCapacityAh', 'Data sheet, page 2', '41 Ah at 0.2C and 23 °C'),
        ('ratedEnergyWh', 'Type plate, photo', '2,124 Wh'), ('massKg', 'Data sheet, page 1', '14.7 ± 0.3 kg'),
        ('maximumDischargeA', 'Data sheet, page 3', '5C continuous'), ('expectedCycles', 'Data sheet, page 4', '1,000 cycles to 80% capacity')) AS s (field, document, stated_as);

    INSERT INTO fleet (id, organisation_id, code, name, created_at) VALUES
        (pg_temp.nr(4, 1), doha, 'NORTH', 'North farm', pg_temp.ago(347)), (pg_temp.nr(4, 2), doha, 'SOUTH', 'South farm', pg_temp.ago(347)),
        (pg_temp.nr(4, 3), doha, 'TRAIN', 'Training', pg_temp.ago(347));

    PERFORM set_config('app.person_id', layla::text, true);
    -- Test devices, and a protocol that counts only in the demo.
    INSERT INTO evidence_source (id, organisation_id, kind, name, maker, model, serial_number, calibration_reference, calibrated_until, active, created_at) VALUES
        (bench1, doha, 'BENCH_TESTER', 'Bench 1', 'Halden', 'BT-60', 'BT-0117', 'CAL-0098', (pg_temp.ago(-19))::date, true, pg_temp.ago(347)),
        (bench2, doha, 'BENCH_TESTER', 'Bench 2', 'Halden', 'BT-60', 'BT-0142', 'CAL-0118', (pg_temp.ago(-129))::date, true, pg_temp.ago(347)),
        (pg_temp.nr(3, 3), doha, 'PERSON', 'By hand', NULL, NULL, NULL, NULL, NULL, true, pg_temp.ago(347)),
        (pg_temp.nr(3, 4), doha, 'BENCH_TESTER', 'Old bench', 'Halden', 'BT-30', 'BT-0023', 'CAL-0031', (pg_temp.ago(540))::date, false, pg_temp.ago(347)),
        (shop_bench, shop, 'BENCH_TESTER', 'Shop bench', 'Halden', 'BT-60', 'BT-0204', 'CAL-0131', (pg_temp.ago(-88))::date, true, pg_temp.ago(347));
    INSERT INTO test_protocol (code, version, title, status, body) VALUES ('CAP-DEMO', '1.0', 'Capacity test for large lithium packs, for the sample data', 'DRAFT', '{
        "demoOnly": true, "dischargeRate": 0.2, "dischargeRateTolerance": 0.02, "startTemperatureC": { "minimum": 20, "maximum": 25 },
        "requires": ["DISCHARGE_CAPACITY", "DISCHARGE_ENERGY", "DISCHARGE_CURRENT", "CUTOFF_VOLTAGE", "TEMPERATURE_START", "TEMPERATURE_MAX"],
        "asksFor": ["CYCLE_COUNT"], "requiresUncertainty": ["DISCHARGE_CAPACITY"] }') ON CONFLICT DO NOTHING;
    INSERT INTO protocol_activation (organisation_id, protocol_code, protocol_version, reviewed_by, reviewed_on, activated_by, activated_at)
    SELECT o, 'CAP-DEMO', '1.0', 'Dr. Amina Rahman (made up)', (pg_temp.ago(348))::date, p, pg_temp.ago(347, '12:00') FROM (VALUES (doha, layla), (shop, hana)) AS a (o, p);

    -- The batteries. All numbers but the first and the last two are days ago: made, registered, first used, last tested.
    -- Without a last test nobody has ever measured the battery.
    CREATE TEMP TABLE story_battery ON COMMIT DROP AS SELECT v.*, pg_temp.nr(5, v.n) AS id FROM (VALUES
        (163, 'HT-88109', 170, 50, 50, 22, 39.7, 12), (164, 'HT-88301', 170, 50, 50, 22, 39.4, 14), (165, 'HT-88302', 170, 50, 49, 15, 39.1, 9),
        (159, 'HT-88274', 290, 150, 148, 15, 38.8, 41), (160, 'HT-88275', 290, 150, 148, 15, 38.5, 47), (143, 'HT-88214', 650, 346, 330, 8, 37.4, 96),
        (144, 'HT-88215', 650, 346, 345, 5, 37.2, 101), (145, 'HT-88216', 650, 346, 340, 15, 36.9, 104), (150, 'HT-88230', 620, 346, 345, 203, 36.2, 88),
        (151, 'HT-88231', 620, 346, 338, 20, 36.0, 121), (152, 'HT-88232', 620, 346, 330, 15, 35.8, 126), (146, 'HT-88219', 650, 346, 345, 15, 35.5, 131),
        (147, 'HT-88220', 650, 346, 345, 15, 35.2, 139), (137, 'HT-88140', 760, 346, 420, 14, 34.9, 148), (138, 'HT-88141', 760, 346, 420, 15, 34.6, 155),
        (142, 'HT-88213', 640, 346, 345, 10, 34.0, 187), (139, 'HT-88142', 760, 346, 430, 15, 33.8, 171), (134, 'HT-88131', 790, 346, 440, 15, 33.5, 178),
        (135, 'HT-88132', 790, 346, 440, 15, 33.1, 183), (129, 'HT-87990', 860, 346, 510, 21, 32.3, 204), (130, 'HT-87991', 860, 346, 510, 15, 31.6, 219),
        (131, 'HT-87992', 860, 346, 520, 21, 31.0, 226), (121, 'HT-87902', 920, 346, 560, 13, 29.7, 241), (122, 'HT-87903', 920, 346, 560, 15, 28.9, 258),
        (123, 'HT-87904', 920, 346, 580, 15, 27.6, 274), (115, 'HT-87815', 980, 346, 640, 15, 26.4, 301), (116, 'HT-87816', 980, 346, 640, 15, 25.3, 322),
        (97, 'HT-87410', 1090, 346, 800, 15, 23.9, 398), (98, 'HT-87411', 1090, 346, 799, 15, 22.8, 431), (91, 'HT-87355', 1120, 346, 830, 64, 21.4, 447),
        (85, 'HT-87298', 1180, 346, 860, 5, 18.9, 512), (88, 'HT-87301', 1180, 346, 700, 95, 29.3, 262),
        (110, 'HT-87711', 1010, 346, 48, NULL, NULL, NULL), (111, 'HT-87712', 1010, 346, 345, NULL, NULL, NULL), (118, NULL, 990, 346, NULL, NULL, NULL, NULL),
        (166, 'HT-88303', 170, 20, NULL, NULL, NULL, NULL), (167, 'HT-88304', 170, 20, NULL, NULL, NULL, NULL), (168, 'HT-88305', 170, 20, NULL, NULL, NULL, NULL),
        (169, 'HT-88306', 170, 20, NULL, NULL, NULL, NULL),
        -- These have left the fleet since.
        (79, 'HT-87120', 1290, 346, 900, 143, 25.0, 389), (76, 'HT-87117', 1290, 346, 900, 162, 27.4, 341), (71, 'HT-87061', 1330, 346, 930, 203, 24.1, 402),
        (70, 'HT-87060', 1330, 346, 930, 217, 17.0, 533), (66, 'HT-87003', 1370, 346, 960, 235, 26.0, 365), (64, 'HT-87001', 1370, 346, 960, 256, 16.0, 548),
        (61, 'HT-86950', 1400, 346, 990, 268, 23.0, 411), (60, 'HT-86949', 1400, 346, 990, 286, 15.0, 571), (55, 'HT-86880', 1440, 346, 1000, 301, 28.0, 322),
        (52, 'HT-86877', 1440, 346, 1000, 316, 14.0, 590), (50, 'HT-86875', 1440, 346, 1000, 329, 24.0, 418)
    ) AS v (n, serial, made, registered, used, tested, ah, cycles);

    PERFORM set_config('app.organisation_id', doha::text, true), set_config('app.person_id', noor::text, true);
    INSERT INTO component_instance (id, public_code, component_type_id, status, created_at, no_number_reason)
    SELECT id, 'BAT-' || lpad(n::text, 4, '0'), battery, 'AVAILABLE', pg_temp.ago(registered, '08:00'), CASE WHEN serial IS NULL THEN 'Old glue covers the plate' END FROM story_battery ORDER BY n;
    INSERT INTO battery_unit (component_instance_id, manufactured_month, manufactured_place, first_used_on, changed_by, changed_at)
    SELECT id, date_trunc('month', pg_temp.ago(made))::date, 'Halden, Norway', (pg_temp.ago(used))::date, noor, pg_temp.ago(registered, '08:00') FROM story_battery;
    INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value, recorded_by, recorded_at)
    SELECT pg_temp.nr(6, n), id, battery, 'MAKER_SERIAL', serial, noor, pg_temp.ago(registered, '08:00') FROM story_battery WHERE serial IS NOT NULL ORDER BY n;
    -- One battery came without a number. When somebody had cleaned its plate, it was a number that a second one carries too.
    INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value, status, note, recorded_by, recorded_at)
    VALUES (pg_temp.nr(6, 118), pg_temp.nr(5, 118), battery, 'MAKER_SERIAL', 'HT-88109', 'DISPUTED', 'BAT-0163 carries the same number', sami, pg_temp.ago(49, '10:15'));
    UPDATE work_item SET created_at = pg_temp.ago(49, '10:15') WHERE kind = 'IDENTITY_DISPUTED' AND organisation_id = doha;
    -- One battery got new electronics, which count from zero.
    INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value, status, note, recorded_by, recorded_at, ended_at) VALUES
        (pg_temp.nr(6, 1001), pg_temp.nr(5, 121), battery, 'ELECTRONICS_ID', 'BMS-10441', 'REPLACED', 'New electronics', noor, pg_temp.ago(346, '08:00'), pg_temp.ago(120, '16:20')),
        (pg_temp.nr(6, 1002), pg_temp.nr(5, 121), battery, 'ELECTRONICS_ID', 'BMS-20877', 'ACTIVE', NULL, layla, pg_temp.ago(120, '16:20'), NULL);
    INSERT INTO part_identifier_change (id, part_identifier_id, component_instance_id, was, status, note, changed_by, changed_at)
    VALUES (pg_temp.nr(18, 1), pg_temp.nr(6, 1001), pg_temp.nr(5, 121), 'ACTIVE', 'REPLACED', 'New electronics', layla, pg_temp.ago(120, '16:20'));
    INSERT INTO electronics_change (id, component_instance_id, changed_at, cycles_before, cycles_are_exact, note, organisation_id, recorded_by, recorded_at)
    VALUES (pg_temp.nr(19, 1), pg_temp.nr(5, 121), pg_temp.ago(120, '15:30'), 194, true, 'The old electronics lost the connection', doha, layla, pg_temp.ago(120, '16:20'));
    INSERT INTO part_label (token, component_instance_id, created_by, created_at) SELECT pg_temp.token(), id, noor, pg_temp.ago(registered, '08:10') FROM story_battery;

    -- Four motors in each drone, and two that replaced a noisy one.
    INSERT INTO component_instance (id, public_code, component_type_id, serial_number, status, created_at)
    SELECT pg_temp.nr(7, n), 'MOT-' || lpad(n::text, 4, '0'), motor, 'HMS-' || (40000 + n * 7), 'AVAILABLE', pg_temp.ago(CASE WHEN n BETWEEN 303 AND 306 OR n BETWEEN 331 AND 334 THEN 50 ELSE 346 END, '08:00')
      FROM generate_series(287, 336) n;

    -- The drones, and everything that was built in, swapped or checked. `ord` keeps the order within a day.
    CREATE TEMP TABLE story_drone ON COMMIT DROP AS SELECT v.*, pg_temp.nr(8, v.n) AS id FROM (VALUES
        (1, 1, 346, 144), (2, 1, 346, 142), (3, 1, 346, 111), (4, 1, 346, 122), (5, 2, 50, 164), (6, 2, 346, 138),
        (7, 2, 346, 85), (8, 2, 346, 97), (9, 2, 346, 150), (10, 3, 346, 130), (11, 3, 346, 123), (12, 3, 50, 163)) AS v (n, fleet, registered, first_battery);
    CREATE TEMP TABLE story_event ON COMMIT DROP AS
    SELECT e.*, row_number() OVER (PARTITION BY e.drone ORDER BY e.at) AS version FROM (
        SELECT n AS drone, pg_temp.ago(registered, '09:00') AS at, 'DRONE_REGISTERED' AS what, NULL AS slot, NULL::uuid AS part_in, NULL::uuid AS part_out, NULL AS says, noor AS person FROM story_drone
        UNION ALL
        SELECT n, pg_temp.ago(registered - 1, '10:00'), 'COMPONENT_INSTALLED', 'BATTERY_PRIMARY', pg_temp.nr(5, first_battery), NULL, NULL, sami FROM story_drone
        UNION ALL
        SELECT n, pg_temp.ago(registered - 1, '10:00') + m * interval '6 minutes', 'COMPONENT_INSTALLED', 'MOTOR_' || m, pg_temp.nr(7, 282 + n * 4 + m), NULL, NULL, sami FROM story_drone, generate_series(1, 4) m
        UNION ALL
        SELECT s.drone, pg_temp.ago(s.day, s.hour::time), 'COMPONENT_REPLACED', 'BATTERY_PRIMARY', pg_temp.nr(5, s.new), pg_temp.nr(5, s.old), s.says, s.person FROM (VALUES
            (2, 215, '14:20', 152, 142, 'Weaker than the others', sami), (8, 295, '11:05', 98, 97, 'Swelling at one corner', layla), (4, 60, '09:40', 121, 122, 'Regular rotation', sami),
            (3, 48, '15:10', 110, 111, 'Regular rotation', sami), (10, 21, '08:50', 129, 130, 'Regular rotation', layla), (11, 21, '09:15', 131, 123, 'Regular rotation', layla),
            (1, 19, '13:30', 143, 144, 'Regular rotation', sami), (2, 19, '13:50', 151, 152, 'Regular rotation', sami), (7, 19, '14:15', 142, 85, 'Voltage drops under load', sami),
            (6, 14, '10:25', 137, 138, 'Regular rotation', layla)) AS s (drone, day, hour, new, old, says, person)
        UNION ALL
        SELECT s.drone, pg_temp.ago(64, s.hour::time), 'COMPONENT_REPLACED', 'MOTOR_3', pg_temp.nr(7, s.new), pg_temp.nr(7, 285 + s.drone * 4), s.says, sami FROM (VALUES
            (7, '11:30', 335, 'Noisy bearing'), (9, '15:45', 336, 'Runs hot')) AS s (drone, hour, new, says)
        UNION ALL
        SELECT s.drone, pg_temp.ago(s.day, s.hour::time), 'MAINTENANCE_RECORDED', NULL, NULL, NULL, s.says, s.person FROM (VALUES
            (4, 11, '10:00', 'Propellers checked: no cracks', sami), (7, 203, '09:20', 'Propellers checked: no cracks', layla), (8, 15, '16:10', 'Battery holder tightened', sami),
            (1, 120, '10:45', 'Arms and screws checked', layla), (10, 98, '12:15', 'Landing gear straightened', sami)) AS s (drone, day, hour, says, person)) e;

    INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at, fleet_id)
    SELECT d.id, model, 'AX-' || lpad(d.n::text, 2, '0'), 'AX7-24-' || lpad((d.n * 10 + 1)::text, 4, '0'), 'ACTIVE', (SELECT max(e.version) FROM story_event e WHERE e.drone = d.n), pg_temp.ago(d.registered, '09:00'),
           pg_temp.nr(4, d.fleet)
      FROM story_drone d ORDER BY d.n;
    INSERT INTO lifecycle_event (id, drone_id, lifecycle_version, event_type, effective_at, recorded_at, actor_issuer, actor_subject, correlation_id)
    SELECT pg_temp.nr(9, e.drone * 1000 + e.version::int), pg_temp.nr(8, e.drone), e.version, e.what, e.at, e.at, p.issuer, p.subject, pg_temp.nr(10, e.drone * 1000 + e.version::int)
      FROM story_event e JOIN person p ON p.id = e.person ORDER BY e.at, e.drone;
    INSERT INTO component_installation (id, drone_id, component_instance_id, slot_code, valid_from, valid_to, installed_lifecycle_version, removed_lifecycle_version)
    SELECT pg_temp.nr(11, e.drone * 1000 + e.version::int), pg_temp.nr(8, e.drone), e.part_in, e.slot, e.at, r.at, e.version, r.version
      FROM story_event e LEFT JOIN story_event r ON r.drone = e.drone AND r.slot = e.slot AND r.part_out = e.part_in AND r.at > e.at WHERE e.part_in IS NOT NULL ORDER BY e.at, e.drone;
    INSERT INTO replacement_event (lifecycle_event_id, drone_id, slot_code, removed_component_instance_id, installed_component_instance_id, removed_installation_id, installed_installation_id, reason)
    SELECT pg_temp.nr(9, e.drone * 1000 + e.version::int), pg_temp.nr(8, e.drone), e.slot, e.part_out, e.part_in, o.id, i.id, e.says
      FROM story_event e JOIN component_installation o ON o.drone_id = pg_temp.nr(8, e.drone) AND o.component_instance_id = e.part_out AND o.valid_to = e.at
      JOIN component_installation i ON i.drone_id = o.drone_id AND i.component_instance_id = e.part_in AND i.valid_from = e.at WHERE e.what = 'COMPONENT_REPLACED' ORDER BY e.at, e.drone;
    INSERT INTO maintenance_event (lifecycle_event_id, drone_id, maintenance_type, description, performed_at)
    SELECT pg_temp.nr(9, drone * 1000 + version::int), pg_temp.nr(8, drone), 'INSPECTION', says, at FROM story_event WHERE what = 'MAINTENANCE_RECORDED' ORDER BY at;

    -- Capacity tests: the last one from the list above and up to two older ones, along a straight line back to the first day.
    CREATE TEMP TABLE story_test ON COMMIT DROP AS
    SELECT row_number() OVER (ORDER BY t.observed, t.part) AS n, t.*, NULL::integer AS corrects, NULL::text AS why FROM (
        SELECT b.id AS part, b.n AS bat, pg_temp.ago(d, '09:00') + (b.n % 9) * interval '25 minutes' AS observed, pg_temp.ago(d, '09:45') + (b.n % 9) * interval '25 minutes' AS recorded,
               round(b.ah + (40.2 + (b.n % 7) * 0.1 - b.ah) * (d - b.tested) / greatest(b.used - b.tested, 1) + CASE WHEN k > 0 THEN ((b.n * 7 + k * 3) % 5 - 2) * 0.1 ELSE 0 END, 1) AS ah,
               round(b.cycles * (b.used - d)::numeric / greatest(b.used - b.tested, 1))::integer AS cycles,
               doha AS org, CASE WHEN b.n % 3 = 0 THEN bench1 ELSE bench2 END AS source, CASE WHEN b.n % 4 = 1 THEN layla ELSE sami END AS person
          FROM story_battery b CROSS JOIN generate_series(0, 2) k CROSS JOIN LATERAL (SELECT b.tested + k * (158 + b.n % 11) AS d) x
         WHERE b.tested IS NOT NULL AND b.n NOT IN (142, 98) AND (k = 0 OR d <= least(b.registered, b.used) - 2)
        UNION ALL
        SELECT pg_temp.nr(5, v.bat), v.bat, pg_temp.ago(v.day, v.hour::time), pg_temp.ago(least(v.day, 345), v.hour::time) + interval '40 minutes', v.ah, v.cycles, doha, bench2, v.person FROM (VALUES
            (142, 10, '09:10', 34.0, 187, sami), (142, 12, '10:30', 34.3, 185, sami), (142, 345, '14:00', 39.4, 2, sami),
            (98, 15, '09:35', 22.8, 431, sami), (98, 296, '10:15', 28.5, 312, layla), (98, 499, '11:00', 34.2, 176, sami), (98, 799, '09:00', 40.5, 1, sami)) AS v (bat, day, hour, ah, cycles, person)) t;
    -- The shop typed a wrong number and corrected it five minutes later.
    INSERT INTO story_test SELECT 901, pg_temp.nr(5, 142), 142, pg_temp.ago(191, '11:00'), pg_temp.ago(191, '11:35'), 3.69, 92, shop, shop_bench, hana, NULL, NULL;
    INSERT INTO story_test SELECT 902, pg_temp.nr(5, 142), 142, pg_temp.ago(191, '11:00'), pg_temp.ago(191, '11:40'), 36.9, 92, shop, shop_bench, hana, 901, 'Decimal point was wrong';

    -- The same slip three times at the same bench, by two people. AERIS asks for its cause.
    INSERT INTO story_test SELECT 903 + row_number() OVER (ORDER BY t.recorded), t.part, t.bat, t.observed, t.recorded - interval '5 minutes', round(t.ah / 10, 2), t.cycles, t.org, t.source, t.person, NULL, NULL
      FROM story_test t WHERE t.bat IN (143, 151, 137) AND t.observed > pg_temp.ago(30);
    UPDATE story_test t SET corrects = w.n, why = 'Decimal point was wrong' FROM story_test w WHERE w.n BETWEEN 904 AND 906 AND t.n < 900 AND t.part = w.part AND t.observed = w.observed;

    -- Two benches say something else about the same battery, three days apart. The remark below explains why.
    INSERT INTO story_test SELECT 903, pg_temp.nr(5, 134), 134, pg_temp.ago(18, '10:05'), pg_temp.ago(18, '10:50'), 36.1, 177, doha, bench1, layla, NULL, NULL;

    INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, recorded_at, organisation_id, source_id, protocol_code, protocol_version, corrects_evidence_id,
                          correction_reason, recorded_by, idempotency_key, request_sha256)
    SELECT pg_temp.nr(12, n::int), part, 'CAPACITY_TEST', 'SIMULATED', 'ON_BENCH', observed, recorded, org, source, 'CAP-DEMO', '1.0', pg_temp.nr(12, corrects), why, person, 'demo-story-' || n, sha256_hex('demo ' || n)
      FROM story_test ORDER BY recorded, n;
    INSERT INTO evidence_value (evidence_id, property_code, value, uncertainty)
    SELECT pg_temp.nr(12, t.n::int), v.property, v.value, v.uncertainty FROM story_test t CROSS JOIN LATERAL (VALUES
        ('DISCHARGE_CAPACITY', t.ah, 0.4), ('DISCHARGE_ENERGY', round(t.ah * 51.6), NULL), ('DISCHARGE_CURRENT', 8.2, NULL), ('CUTOFF_VOLTAGE', 42.0, NULL),
        ('TEMPERATURE_START', 21.5 + t.n % 5 * 0.5, NULL), ('TEMPERATURE_MAX', 30.0 + t.n % 7 * 0.5, NULL), ('CYCLE_COUNT', t.cycles, NULL)) AS v (property, value, uncertainty);
    INSERT INTO evidence_value (evidence_id, property_code, value) SELECT pg_temp.nr(12, n::int), 'CYCLE_COUNTER', cycles - 194 FROM story_test WHERE bat = 121 AND observed > pg_temp.ago(120, '15:30');
    -- What is left, by the method CAPACITY-RETENTION. A test calculates the same with the real method and compares.
    INSERT INTO part_assessment (id, component_instance_id, kind, method_code, method_version, status, capacity_retention, uncertainty, simulated, input_sha256, result, assessed_at, organisation_id, assessed_by)
    SELECT pg_temp.nr(13, t.n::int), t.part, 'MEASURED_CAPACITY', 'CAPACITY-RETENTION', '1', 'VALID', round(t.ah / rated, 6), round(0.4 / rated, 6), true, sha256_hex(i.inputs::text),
           jsonb_build_object('capacityAh', t.ah, 'capacityUncertaintyAh', 0.4, 'ratedCapacityAh', rated, 'measuredAt', to_char(t.observed AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'cycles', t.cycles, 'inputs', i.inputs),
           t.recorded, t.org, t.person
      FROM story_test t CROSS JOIN LATERAL (SELECT jsonb_build_object('measuredCapacityAh', t.ah, 'measurementUncertaintyAh', 0.4, 'ratedCapacityAh', rated, 'basis', 'SIMULATED',
           'protocol', 'CAP-DEMO 1.0', 'protocolActive', true, 'insideProtocol', true, 'calibrated', true) AS inputs) i ORDER BY t.recorded, t.n;
    INSERT INTO part_assessment_evidence (assessment_id, evidence_id) SELECT pg_temp.nr(13, n::int), pg_temp.nr(12, n::int) FROM story_test;

    -- Some tests of the resistance, and two inspections.
    INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, recorded_at, organisation_id, source_id, note, recorded_by, idempotency_key, request_sha256)
    SELECT pg_temp.nr(12, v.n), pg_temp.nr(5, v.bat), v.kind, 'SIMULATED', 'ON_BENCH', pg_temp.ago(v.day, v.hour::time), pg_temp.ago(least(v.day, 345), v.hour::time) + interval '10 minutes', doha,
           CASE WHEN v.kind = 'INSPECTION' THEN pg_temp.nr(3, 3) ELSE bench2 END, v.note, sami, 'demo-story-' || v.n, sha256_hex('demo ' || v.n) FROM (VALUES
        (911, 142, 'RESISTANCE_TEST', 12, '11:20', NULL), (912, 98, 'RESISTANCE_TEST', 15, '10:40', NULL), (913, 98, 'RESISTANCE_TEST', 799, '10:00', NULL), (914, 98, 'INSPECTION', 15, '10:55', 'No swelling, no damage'),
        (915, 85, 'RESISTANCE_TEST', 5, '15:10', NULL), (916, 134, 'INSPECTION', 14, '16:00', 'The cable of Bench 1 was loose in that week')) AS v (n, bat, kind, day, hour, note);
    INSERT INTO evidence_value (evidence_id, property_code, value, uncertainty)
    SELECT pg_temp.nr(12, v.n), 'PACK_RESISTANCE', v.value, 0.5 FROM (VALUES (911, 18.6), (912, 41.0), (913, 20.5), (915, 57.2)) AS v (n, value);

    -- A report, some photos and a manual. The backend brings their content (db/demo/files), and a test compares it with these fingerprints.
    INSERT INTO stored_file (id, organisation_id, sha256, size_bytes, media_type, original_name, storage_key, uploaded_by, uploaded_at, scan_status, keep_until)
    SELECT pg_temp.nr(21, v.n), doha, v.sha256, v.size, v.kind, v.name, pg_temp.nr(21, v.n), v.person, pg_temp.ago(v.day, v.hour::time), 'CLEAN', current_date + interval '10 years' FROM (VALUES
        (1, 'application/pdf', 'Capacity test HT-88213.pdf', 32579, 'fe6d24814a72a8e43c0ab64811e43634dec2d726d747c022b876561f407ac1ed', sami, 10, '09:44'),
        (2, 'image/jpeg', 'Display of the tester.jpg', 89207, '81c8ba1cc118b752b9e19cde0ae6e8f0c5ed6559c8f8107f1ff81564a5741803', sami, 10, '09:45'),
        (3, 'image/jpeg', 'Type plate HT-87411.jpg', 97441, '60f870d837e149a4c45222d3e417f2119d52875a7527cf0b2c05c4732cb0af49', sami, 15, '10:58'),
        (4, 'image/jpeg', 'Thickness HT-87411.jpg', 57402, '6e71095941116772583ab017d5804332397610b44ef37e7166874532526e5b16', sami, 15, '10:59'),
        (5, 'application/pdf', 'How to take the HX-41 apart.pdf', 28509, '707b5ac06d152756c920cd009e722a770fe173b1a200f9a3fc5d7ca78c1b00f7', layla, 344, '11:20')) AS v (n, kind, name, size, sha256, person, day, hour);
    INSERT INTO evidence_file (evidence_id, file_id, role)
    SELECT pg_temp.nr(12, n::int), pg_temp.nr(21, v.file), v.role FROM story_test, (VALUES (1, 'TEST_REPORT'), (2, 'PHOTO')) AS v (file, role) WHERE bat = 142 AND observed = pg_temp.ago(10, '09:10');
    INSERT INTO evidence_file (evidence_id, file_id, role) VALUES (pg_temp.nr(12, 914), pg_temp.nr(21, 3), 'PHOTO'), (pg_temp.nr(12, 914), pg_temp.nr(21, 4), 'PHOTO');
    INSERT INTO model_document (component_type_id, file_id, kind, access_level, added_by, added_at) VALUES (battery, pg_temp.nr(21, 5), 'DISMANTLING', 'LEGITIMATE_INTEREST', layla, pg_temp.ago(344, '11:25'));

    -- What people decided, and how it turned out 90 days later.
    CREATE TEMP TABLE story_decision ON COMMIT DROP AS SELECT * FROM (VALUES
        (14, 85, 4, 'RECYCLE', 'Too weak for any second use, and the resistance has nearly tripled.', noor, NULL, NULL, NULL),
        (13, 91, 63, 'REUSE', 'Still good for the ground power unit.', noor, NULL, NULL, NULL),
        (12, 88, 95, 'REPAIR', 'Two cells are weaker than the others. The shop replaces them.', noor, NULL, NULL, NULL),
        (11, 79, 142, 'REUSE', 'Good enough to store solar power for years.', noor, 'BETTER', 5200, 'Sold for more than planned'),
        (10, 76, 161, 'REPAIR', 'One bad connector.', khalid, 'FAILED_IN_USE', -1150, 'The new connector failed after three weeks'),
        (9, 71, 202, 'REUSE', 'Good enough to store solar power for years.', noor, 'AS_EXPECTED', 4800, NULL),
        (8, 70, 216, 'RECYCLE', 'Less than half is left.', noor, 'AS_EXPECTED', NULL, NULL),
        (7, 66, 234, 'KEEP', 'Enough for short training flights.', khalid, 'WORSE', NULL, 'It lost ten points in two months'),
        (6, 64, 255, 'RECYCLE', 'Less than half is left.', noor, 'AS_EXPECTED', NULL, NULL),
        (5, 61, 267, 'REUSE', 'Good enough to store solar power for years.', noor, 'AS_EXPECTED', 4600, NULL),
        (4, 60, 285, 'HARVEST', 'The electronics and ten cells are still good.', noor, 'AS_EXPECTED', 900, NULL),
        (3, 55, 300, 'REPAIR', 'One weak cell.', khalid, 'AS_EXPECTED', 3100, NULL),
        (2, 52, 315, 'RECYCLE', 'Less than half is left.', noor, 'AS_EXPECTED', NULL, NULL),
        (1, 50, 328, 'REUSE', 'Good enough to store solar power for years.', noor, 'AS_EXPECTED', 4700, NULL)) AS v (n, bat, day, route, reason, person, outcome, money, note);
    INSERT INTO decision (id, component_instance_id, route, reason, assessment_id, organisation_id, decided_by, decided_at)
    SELECT pg_temp.nr(14, d.n), pg_temp.nr(5, d.bat), d.route, d.reason, (SELECT a.id FROM part_assessment a WHERE a.component_instance_id = pg_temp.nr(5, d.bat) ORDER BY a.assessed_at DESC LIMIT 1), doha, d.person, pg_temp.ago(d.day, '14:30')
      FROM story_decision d ORDER BY d.day DESC;
    -- What else was possible. For the oldest one nobody was asked, and once nothing else was possible.
    INSERT INTO decision_basis (id, component_instance_id, others, known)
    SELECT d.id, d.component_instance_id, v.others::jsonb, jsonb_build_object(
               'part', jsonb_build_object('id', p.id, 'code', p.public_code, 'serialNumber', p.serial_number, 'typeName', t.name, 'category', t.category),
               'health', jsonb_build_object('status', a.status, 'retentionPercent', round(a.capacity_retention * 100, 1), 'uncertaintyPercent', round(a.uncertainty * 100, 1),
                   'word', CASE WHEN round(round(a.capacity_retention * 100, 1)) >= 80 THEN 'GOOD' WHEN round(round(a.capacity_retention * 100, 1)) >= 60 THEN 'WORN' ELSE 'WEAK' END, 'capacityAh', a.result -> 'capacityAh',
                   'capacityUncertaintyAh', a.result -> 'capacityUncertaintyAh', 'ratedCapacityAh', a.result -> 'ratedCapacityAh', 'measuredAt', a.result -> 'measuredAt', 'cycles', a.result -> 'cycles', 'reasons', '[]'::jsonb,
                   'kind', a.kind, 'simulated', true, 'assessedAt', to_char(a.assessed_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'assessmentId', a.id),
               'findings', '[{"code": "SIMULATED"}, {"code": "CONDITIONS_MET"}, {"code": "NOT_REPEATED"}, {"code": "NO_FILE"}]'::jsonb)
      FROM (VALUES
        (14, '[{"route": "REUSE", "whyNot": "No buyer takes a battery with less than half."}, {"route": "HARVEST", "whyNot": "The resistance of all cells has risen."}]'),
        (13, '[{"route": "RECYCLE", "whyNot": "More than half is left, and the power unit needs little."}]'),
        (12, '[{"route": "REUSE", "whyNot": "A battery that flies is worth more than one for solar power."}, {"route": "RECYCLE", "whyNot": "Only two cells are weak."}]'),
        (11, '[{"route": "REPAIR", "whyNot": "All cells are worn the same, so there is nothing to repair."}]'),
        (10, '[{"route": "REUSE", "whyNot": "It is still strong enough to fly."}]'),
        (9, '[{"route": "RECYCLE", "whyNot": "More than half is left."}]'),
        (8, '[{"route": "REUSE", "whyNot": "No buyer takes a battery with less than half."}]'),
        (7, '[{"route": "REPAIR", "whyNot": "A repair costs more than training flights are worth."}]'),
        (6, '[{"route": "HARVEST", "whyNot": "The electronics are of the first series, nobody needs them."}]'),
        (5, '[{"route": "RECYCLE", "whyNot": "More than half is left."}]'),
        (4, '[{"route": "RECYCLE", "whyNot": "Good electronics would be lost."}]'),
        (3, '[{"route": "REUSE", "whyNot": "Only one cell is weak."}]'),
        (2, '[]')) AS v (n, others)
      JOIN decision d ON d.id = pg_temp.nr(14, v.n) JOIN part_assessment a ON a.id = d.assessment_id JOIN component_instance p ON p.id = d.component_instance_id JOIN component_type t ON t.id = p.component_type_id ORDER BY v.n;
    -- Two people saw it differently, and both were right.
    INSERT INTO decision_opinion (id, decision_id, component_instance_id, route, opinion, organisation_id, written_by, written_at) VALUES
        (pg_temp.nr(20, 1), pg_temp.nr(14, 7), pg_temp.nr(5, 66), 'REUSE', 'It gets weaker faster than the others. I would not fly it.', doha, layla, pg_temp.ago(233, '08:40')),
        (pg_temp.nr(20, 2), pg_temp.nr(14, 10), pg_temp.nr(5, 76), 'REUSE', 'The plug got hot. A new one will not last.', doha, sami, pg_temp.ago(160, '15:20'));
    INSERT INTO decision_outcome (id, decision_id, outcome, note, money_saved, currency, recorded_by, recorded_at)
    SELECT pg_temp.nr(15, n), pg_temp.nr(14, n), outcome, note, money, CASE WHEN money IS NOT NULL THEN 'QAR' END, person, pg_temp.ago(day - 90, '10:30') FROM story_decision WHERE outcome IS NOT NULL ORDER BY day DESC;

    -- Sold batteries belong to the buyer, one is at the repair shop, and the others were taken out of use.
    PERFORM transfer_part(pg_temp.nr(16, n), pg_temp.nr(5, bat), solar, solar, pg_temp.ago(day - 12, '12:00'), 'Sold for solar storage') FROM story_decision WHERE route = 'REUSE' AND outcome IS NOT NULL ORDER BY day DESC;
    PERFORM transfer_part(pg_temp.nr(16, 12), pg_temp.nr(5, 88), doha, shop, pg_temp.ago(93, '12:00'), 'Two weak cells');
    INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, component_instance_id, can_add_evidence, purpose, valid_from, valid_to, granted_by)
    VALUES (pg_temp.nr(17, 1), doha, shop, pg_temp.nr(5, 88), true, 'Repair: two weak cells', pg_temp.ago(93, '12:00'), pg_temp.ago(-60, '12:00'), noor);
    INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, component_instance_id, can_add_evidence, purpose, valid_from, valid_to, granted_by, revoked_at, revoked_by)
    VALUES (pg_temp.nr(17, 2), doha, shop, pg_temp.nr(5, 142), true, 'Second opinion on the capacity', pg_temp.ago(195, '12:00'), pg_temp.ago(165, '12:00'), noor, pg_temp.ago(188, '09:00'), noor);
    UPDATE component_instance SET status = 'RETIRED', retired_at = pg_temp.ago(greatest(d.day - CASE d.route WHEN 'KEEP' THEN 150 WHEN 'REPAIR' THEN 120 ELSE 10 END, 30), '12:00')
      FROM story_decision d WHERE component_instance.id = pg_temp.nr(5, d.bat) AND d.outcome IS NOT NULL AND d.route <> 'REUSE';
    PERFORM set_config('app.organisation_id', '', true), set_config('app.person_id', '', true);

    -- What else changed in that year: somebody left, Omar got another role, a fleet got another name, and Bench 1 a new certificate.
    INSERT INTO person (id, issuer, subject, display_name) VALUES (yousef, 'demo', yousef::text, 'Yousef Karim') ON CONFLICT DO NOTHING;
    INSERT INTO membership (id, organisation_id, person_id, role, granted_by, granted_at, ended_at, ended_by) VALUES
        (pg_temp.nr(20, 1), doha, yousef, 'TECHNICIAN', khalid, pg_temp.ago(330), pg_temp.ago(96, '16:30'), khalid),
        (pg_temp.nr(20, 2), doha, omar, 'TECHNICIAN', khalid, pg_temp.ago(347, '00:00'), pg_temp.ago(262, '10:40'), khalid);
    UPDATE membership SET follows = pg_temp.nr(20, 2), granted_at = pg_temp.ago(262, '10:40') WHERE organisation_id = doha AND person_id = omar AND ended_at IS NULL;
    INSERT INTO setting_change (organisation_id, about, about_id, field, before, after, changed_at, changed_by) VALUES
        (doha, 'FLEET', pg_temp.nr(4, 1), 'NAME', 'North field', 'North farm', pg_temp.ago(204, '10:05'), noor),
        (doha, 'DEVICE', bench1, 'CALIBRATION_REFERENCE', 'CAL-0019', 'CAL-0098', pg_temp.ago(341, '11:30'), layla),
        (doha, 'DEVICE', bench1, 'CALIBRATED_UNTIL', pg_temp.ago(340)::date::text, pg_temp.ago(-19)::date::text, pg_temp.ago(341, '11:30'), layla),
        (doha, 'DEVICE', pg_temp.nr(3, 4), 'ACTIVE', 'true', 'false', pg_temp.ago(300, '15:10'), layla);
END $story$;
