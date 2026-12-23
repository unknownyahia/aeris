-- Only for "aeris measure", in a second AERIS that is removed afterwards, and for LargeFleetTest: 1,000 drones, 1,500
-- batteries, 15,000 tests and what else comes with them, for the made-up "Doha Agri Drones". The same rules and seals as
-- for real records.
CREATE OR REPLACE FUNCTION pg_temp.nr(kind integer, n integer) RETURNS uuid LANGUAGE sql IMMUTABLE STRICT AS
    $$ SELECT format('0a%s-0000-7000-8000-%s', lpad(kind::text, 6, '0'), lpad(n::text, 12, '0'))::uuid $$;
DO $fleet$
DECLARE
    doha CONSTANT uuid := pg_temp.nr(0, 1);
    noor CONSTANT uuid := '0a000000-0000-7000-8000-0000000000a2';
    sami CONSTANT uuid := '0a000000-0000-7000-8000-0000000000a3';
    battery CONSTANT uuid := pg_temp.nr(2, 41);
    bench CONSTANT uuid := pg_temp.nr(3, 2);
    begin_at CONSTANT timestamptz := now() - interval '330 days';
BEGIN
    PERFORM set_config('app.organisation_id', doha::text, true), set_config('app.person_id', noor::text, true);
    INSERT INTO component_instance (id, public_code, component_type_id, status, created_at)
    SELECT pg_temp.nr(41, n), 'LRG-' || lpad(n::text, 4, '0'), battery, 'AVAILABLE', begin_at FROM generate_series(1, 1500) n;
    INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value, recorded_by, recorded_at)
    SELECT pg_temp.nr(42, n), pg_temp.nr(41, n), battery, 'MAKER_SERIAL', 'LT-' || (500000 + n), noor, begin_at FROM generate_series(1, 1500) n;
    INSERT INTO part_label (token, component_instance_id, created_by, created_at)
    SELECT rpad('TEST' || lpad(n::text, 12, '0'), 26, '7'), pg_temp.nr(41, n), noor, begin_at FROM generate_series(1, 1500) n;
    INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at, fleet_id)
    SELECT pg_temp.nr(40, n), pg_temp.nr(1, 1), 'LX-' || lpad(n::text, 4, '0'), 'LX7-' || (100000 + n), 'ACTIVE', 2, begin_at, pg_temp.nr(4, 1 + n % 3) FROM generate_series(1, 1000) n;
    INSERT INTO lifecycle_event (id, drone_id, lifecycle_version, event_type, effective_at, recorded_at, actor_issuer, actor_subject, correlation_id)
    SELECT pg_temp.nr(43, n * 10 + v), pg_temp.nr(40, n), v, CASE v WHEN 1 THEN 'DRONE_REGISTERED' ELSE 'COMPONENT_INSTALLED' END, begin_at + v * interval '1 hour', begin_at + v * interval '1 hour', p.issuer, p.subject, pg_temp.nr(44, n * 10 + v)
      FROM generate_series(1, 1000) n, generate_series(1, 2) v, person p WHERE p.id = noor ORDER BY v, n;
    INSERT INTO component_installation (id, drone_id, component_instance_id, slot_code, valid_from, installed_lifecycle_version)
    SELECT pg_temp.nr(45, n), pg_temp.nr(40, n), pg_temp.nr(41, n), 'BATTERY_PRIMARY', begin_at + interval '2 hours', 2 FROM generate_series(1, 1000) n;

    -- Ten tests for each battery, one a month, a little less each time.
    CREATE TEMP TABLE large_test ON COMMIT DROP AS
    SELECT (n - 1) * 10 + k AS nr, pg_temp.nr(41, n) AS part, begin_at + k * interval '32 days' + (n % 500) * interval '1 minute' AS observed, round(41.0 - k * (0.4 + (n % 12) * 0.12), 1) AS ah, k * (12 + n % 30) AS cycles
      FROM generate_series(1, 1500) n, generate_series(1, 10) k;
    INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, recorded_at, organisation_id, source_id, protocol_code, protocol_version, recorded_by, idempotency_key, request_sha256)
    SELECT pg_temp.nr(46, nr), part, 'CAPACITY_TEST', 'SIMULATED', 'ON_BENCH', observed, observed + interval '20 minutes', doha, bench, 'CAP-DEMO', '1.0', sami, 'large-' || nr, sha256_hex('large ' || nr) FROM large_test ORDER BY observed, nr;
    INSERT INTO evidence_value (evidence_id, property_code, value, uncertainty)
    SELECT pg_temp.nr(46, t.nr), v.property, v.value, v.uncertainty FROM large_test t CROSS JOIN LATERAL (VALUES
        ('DISCHARGE_CAPACITY', t.ah, 0.4), ('DISCHARGE_ENERGY', round(t.ah * 51.6), NULL), ('DISCHARGE_CURRENT', 8.2, NULL), ('CUTOFF_VOLTAGE', 42.0, NULL),
        ('TEMPERATURE_START', 22.0, NULL), ('TEMPERATURE_MAX', 31.0, NULL), ('CYCLE_COUNT', t.cycles, NULL)) AS v (property, value, uncertainty);
    INSERT INTO part_assessment (id, component_instance_id, kind, method_code, method_version, status, capacity_retention, uncertainty, simulated, input_sha256, result, assessed_at, organisation_id, assessed_by)
    SELECT pg_temp.nr(47, nr), part, 'MEASURED_CAPACITY', 'CAPACITY-RETENTION', '1', 'VALID', round(ah / 41, 6), round(0.4 / 41, 6), true, sha256_hex(nr::text),
           jsonb_build_object('capacityAh', ah, 'capacityUncertaintyAh', 0.4, 'ratedCapacityAh', 41, 'measuredAt', to_char(observed AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'cycles', cycles, 'inputs', '{}'::jsonb),
           observed + interval '20 minutes', doha, sami FROM large_test ORDER BY observed, nr;
    INSERT INTO part_assessment_evidence (assessment_id, evidence_id) SELECT pg_temp.nr(47, nr), pg_temp.nr(46, nr) FROM large_test;

    -- The rest of a large customer: people, battery models, decisions, and a shop that may see some batteries.
    INSERT INTO person (id, issuer, subject, display_name) SELECT pg_temp.nr(48, n), 'large', 'person ' || n, 'Person ' || n FROM generate_series(1, 40) n;
    INSERT INTO membership (id, organisation_id, person_id, role, granted_by)
    SELECT pg_temp.nr(49, n), doha, pg_temp.nr(48, n), (ARRAY['TECHNICIAN', 'ASSESSOR', 'FLEET_MANAGER', 'AUDITOR'])[1 + n % 4], noor FROM generate_series(1, 40) n;
    INSERT INTO component_type (id, type_code, name, category, manufacturer, organisation_id, created_by)
    SELECT pg_temp.nr(50, n), 'LM-' || lpad(n::text, 2, '0'), 'Battery model ' || n, 'BATTERY', 'Halden', doha, noor FROM generate_series(1, 40) n;
    INSERT INTO battery_model (component_type_id, nominal_voltage_v, rated_capacity_ah) SELECT pg_temp.nr(50, n), 51.8, 20 + n FROM generate_series(1, 40) n;
    INSERT INTO battery_model_source (component_type_id, field, document, stated_as, source_url, retrieved_on)
    SELECT pg_temp.nr(50, n), f.field, 'Type plate', f.said, '', current_date FROM generate_series(1, 40) n CROSS JOIN LATERAL (VALUES ('ratedCapacityAh', (20 + n) || ' Ah'), ('nominalVoltageV', '51.8 V')) AS f (field, said);
    INSERT INTO decision (id, component_instance_id, route, reason, assessment_id, organisation_id, decided_by)
    SELECT pg_temp.nr(51, n), pg_temp.nr(41, 1000 + n), (ARRAY['KEEP', 'REUSE', 'REPAIR', 'RECYCLE'])[1 + n % 4], 'One of many decisions', pg_temp.nr(47, (999 + n) * 10 + 10), doha, noor FROM generate_series(1, 200) n;
    INSERT INTO decision_basis (id, component_instance_id, others, known) SELECT pg_temp.nr(51, n), pg_temp.nr(41, 1000 + n), '[{"route": "TEST_AGAIN", "whyNot": "The test is new"}]', '{}' FROM generate_series(1, 200) n;
    INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, component_instance_id, purpose, valid_to, granted_by)
    SELECT pg_temp.nr(52, n), doha, pg_temp.nr(0, 2), pg_temp.nr(41, 1200 + n), 'A second opinion', now() + interval '90 days', noor FROM generate_series(1, 60) n;
    PERFORM set_config('app.organisation_id', '', true), set_config('app.person_id', '', true);
END $fleet$;
ANALYZE;
