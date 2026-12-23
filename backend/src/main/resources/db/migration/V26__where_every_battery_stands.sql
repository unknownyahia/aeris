-- The health of a battery is the newest result of its newest test that counts. Every list, every count and the
-- work queue ask for it, for all batteries at once, and each time the database looked through all tests. Now it keeps the
-- answer for each part, and writes it anew in the same moment as a test, a correction or a result comes in.
--
-- This is no second truth: `standing_now` works it out from the history, `part_standing` keeps what it said, and nobody else
-- can write there. rules.sql and the tests of the backend compare the two.
CREATE TABLE part_standing (
    component_instance_id uuid PRIMARY KEY REFERENCES component_instance (id),
    -- The newest capacity test that counts, and its newest result.
    test_id uuid REFERENCES evidence (id),
    tested_at timestamptz,
    assessment_id uuid REFERENCES part_assessment (id),
    capacity_retention numeric(9, 6),
    cycles numeric,
    -- What came after it: the newest test of any kind that says something about the health, and the highest count of cycles.
    last_test_at timestamptz,
    cycles_since numeric
);

-- It sees what its caller sees. For an old owner, that is the time before the sale.
CREATE FUNCTION standing_now(parts uuid[])
RETURNS TABLE (part uuid, test_id uuid, tested_at timestamptz, assessment_id uuid, capacity_retention numeric, cycles numeric, last_test_at timestamptz, cycles_since numeric)
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
    SELECT p.part, n.id, n.observed_at, r.id, r.capacity_retention, (r.result ->> 'cycles')::numeric,
           (SELECT max(t.observed_at) FROM current_evidence t WHERE t.component_instance_id = p.part AND t.kind IN ('CAPACITY_TEST', 'RESISTANCE_TEST')
               AND (n.observed_at IS NULL OR t.observed_at >= n.observed_at)),
           (SELECT max(v.value) FROM current_evidence t JOIN evidence_value v ON v.evidence_id = t.id AND v.property_code = 'CYCLE_COUNT'
             WHERE t.component_instance_id = p.part AND t.observed_at > n.observed_at)
      FROM unnest(parts) AS p (part)
      LEFT JOIN LATERAL (SELECT e.id, e.observed_at FROM current_evidence e WHERE e.component_instance_id = p.part AND e.kind = 'CAPACITY_TEST'
                          ORDER BY e.observed_at DESC, e.recorded_at DESC LIMIT 1) n ON true
      LEFT JOIN LATERAL (SELECT a.id, a.capacity_retention, a.result FROM part_assessment_evidence x JOIN part_assessment a ON a.id = x.assessment_id
                          WHERE x.evidence_id = n.id ORDER BY a.assessed_at DESC, a.id DESC LIMIT 1) r ON true
$$;

-- Gives back how many have changed.
CREATE FUNCTION refresh_standing(parts uuid[]) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE changed integer;
BEGIN
    -- When two write about the same battery, the second one waits here, and then sees what the first one has written.
    PERFORM 1 FROM part_standing s WHERE s.component_instance_id = ANY (parts) ORDER BY s.component_instance_id FOR UPDATE;
    UPDATE part_standing s SET test_id = x.test_id, tested_at = x.tested_at, assessment_id = x.assessment_id, capacity_retention = x.capacity_retention,
                               cycles = x.cycles, last_test_at = x.last_test_at, cycles_since = x.cycles_since
      FROM standing_now(parts) x
     WHERE s.component_instance_id = x.part AND (s.test_id, s.tested_at, s.assessment_id, s.capacity_retention, s.cycles, s.last_test_at, s.cycles_since)
           IS DISTINCT FROM (x.test_id, x.tested_at, x.assessment_id, x.capacity_retention, x.cycles, x.last_test_at, x.cycles_since);
    GET DIAGNOSTICS changed = ROW_COUNT;
    RETURN changed;
END $$;

-- ---------------------------------------------------------------------------------------------
-- Whatever can change it. Each of these runs once for a whole statement, so a file with 10,000 tests asks once for each portion.
CREATE FUNCTION standing_begins() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    INSERT INTO part_standing (component_instance_id) SELECT id FROM fresh;
    RETURN NULL;
END $$;
CREATE TRIGGER standing_begins AFTER INSERT ON component_instance REFERENCING NEW TABLE AS fresh FOR EACH STATEMENT EXECUTE FUNCTION standing_begins();
-- A new test, a corrected one, and one that was taken back.
CREATE FUNCTION standing_follows_tests() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    PERFORM refresh_standing(ARRAY(SELECT DISTINCT component_instance_id FROM fresh));
    RETURN NULL;
END $$;
CREATE TRIGGER standing_follows_tests AFTER INSERT ON evidence REFERENCING NEW TABLE AS fresh FOR EACH STATEMENT EXECUTE FUNCTION standing_follows_tests();
CREATE TRIGGER standing_follows_tests AFTER INSERT ON evidence_withdrawal REFERENCING NEW TABLE AS fresh FOR EACH STATEMENT EXECUTE FUNCTION standing_follows_tests();
-- The values come after their test, and the result after both.
CREATE FUNCTION standing_follows_cycles() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE parts uuid[] := ARRAY(SELECT DISTINCT e.component_instance_id FROM fresh f JOIN evidence e ON e.id = f.evidence_id WHERE f.property_code = 'CYCLE_COUNT');
BEGIN
    IF cardinality(parts) > 0 THEN PERFORM refresh_standing(parts); END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER standing_follows_cycles AFTER INSERT ON evidence_value REFERENCING NEW TABLE AS fresh FOR EACH STATEMENT EXECUTE FUNCTION standing_follows_cycles();
CREATE FUNCTION standing_follows_results() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    PERFORM refresh_standing(ARRAY(SELECT DISTINCT e.component_instance_id FROM fresh f JOIN evidence e ON e.id = f.evidence_id));
    RETURN NULL;
END $$;
CREATE TRIGGER standing_follows_results AFTER INSERT ON part_assessment_evidence REFERENCING NEW TABLE AS fresh FOR EACH STATEMENT EXECUTE FUNCTION standing_follows_results();

-- The only door. Whoever sees the part today sees where it stands. After a sale, the old owner reads the tests of the own
-- time (`standing_now`), and not this. For a few parts it looks at each one, and for many it asks once for all.
ALTER TABLE part_standing ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION standings_of(parts uuid[]) RETURNS SETOF part_standing LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    IF cardinality(parts) < 30 THEN
        RETURN QUERY SELECT s.* FROM part_standing s WHERE s.component_instance_id = ANY (parts) AND is_my_part(s.component_instance_id);
    ELSE
        RETURN QUERY SELECT s.* FROM part_standing s WHERE s.component_instance_id = ANY (parts) AND s.component_instance_id IN (SELECT my_parts());
    END IF;
END $$;

INSERT INTO part_standing (component_instance_id) SELECT id FROM component_instance;
SELECT refresh_standing(ARRAY(SELECT id FROM component_instance));

DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION standings_of(uuid[]), standing_now(uuid[]), refresh_standing(uuid[]), standing_begins(), standing_follows_tests(), standing_follows_cycles(), standing_follows_results() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION standings_of(uuid[]), standing_now(uuid[]) TO aeris_app;
    REVOKE ALL ON part_standing FROM aeris_app;
END $$;
