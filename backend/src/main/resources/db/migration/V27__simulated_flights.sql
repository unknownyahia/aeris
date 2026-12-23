-- A drone of a demo organisation can fly in the browser. Nothing of that ever happened, so nothing here is sealed, and it
-- goes after 30 days. What stays is one line at the battery that was in the drone, marked as simulated (`evidence`).
CREATE TABLE simulated_flight (
    id uuid PRIMARY KEY,
    drone_id uuid NOT NULL REFERENCES drone (id),
    pilot_id uuid NOT NULL REFERENCES person (id),
    took_off_at timestamptz NOT NULL,
    landed_at timestamptz CHECK (landed_at >= took_off_at)
);
-- A drone flies once at a time, also when two people press the button in the same moment.
CREATE UNIQUE INDEX uq_simulated_flight_in_the_air ON simulated_flight (drone_id) WHERE landed_at IS NULL;
CREATE INDEX ix_simulated_flight_drone ON simulated_flight (drone_id, took_off_at DESC);

-- A flight is a chain of legs. In each one nobody changes anything, so the place of the drone at every moment follows from
-- how the leg began. That is why there is one row for each order of the pilot, and not one for every second.
CREATE TABLE simulated_leg (
    flight_id uuid NOT NULL REFERENCES simulated_flight (id) ON DELETE CASCADE,
    number integer NOT NULL CHECK (number >= 1),
    doing varchar(16) NOT NULL CHECK (doing IN ('RISING', 'HOLDING', 'STEERED', 'STOPPED', 'LANDING', 'LANDED')),
    why varchar(16) CHECK (why IN ('PILOT', 'SILENCE', 'BATTERY_LOW', 'BATTERY_EMPTY')),
    since timestamptz NOT NULL,
    -- When it ends by itself. Empty: only an order ends it.
    until timestamptz CHECK (until >= since),
    -- Metres from the pad, and degrees clockwise from north.
    east double precision NOT NULL,
    north double precision NOT NULL,
    height double precision NOT NULL,
    heading double precision NOT NULL,
    -- Metres and degrees per second, as the pilot sees them.
    forward double precision NOT NULL,
    sideways double precision NOT NULL,
    up double precision NOT NULL,
    turn double precision NOT NULL,
    -- Per cent at the beginning, and per cent per second.
    charge double precision NOT NULL CHECK (charge BETWEEN 0 AND 100),
    drain double precision NOT NULL CHECK (drain >= 0),
    PRIMARY KEY (flight_id, number)
);

ALTER TABLE simulated_flight ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON simulated_flight FOR SELECT USING (is_my_drone(drone_id));
CREATE POLICY add ON simulated_flight FOR INSERT WITH CHECK (drone_id IN (SELECT my_changeable_drones()));
CREATE POLICY change ON simulated_flight FOR UPDATE USING (drone_id IN (SELECT my_changeable_drones()));
ALTER TABLE simulated_leg ENABLE ROW LEVEL SECURITY;
CREATE POLICY see ON simulated_leg FOR SELECT USING (EXISTS (SELECT 1 FROM simulated_flight f WHERE f.id = flight_id));
CREATE POLICY add ON simulated_leg FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM simulated_flight f WHERE f.id = flight_id AND f.drone_id IN (SELECT my_changeable_drones())));

-- For the clock of the flights: which drones are in the air, and when does something happen to them by itself? It learns
-- nothing else about them.
CREATE FUNCTION drones_in_the_air() RETURNS TABLE (drone uuid, until timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
    SELECT f.drone_id, (SELECT l.until FROM simulated_leg l WHERE l.flight_id = f.id ORDER BY l.number DESC LIMIT 1) FROM simulated_flight f WHERE f.landed_at IS NULL
$$;

-- What the night removes, now also the simulated flights.
CREATE OR REPLACE FUNCTION remove_expired(at_most integer) RETURNS TABLE (what text, removed integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    what := 'answers'; -- kept for two days, so a request that comes twice gets the same answer
    DELETE FROM answered_request a WHERE a.ctid IN (SELECT ctid FROM answered_request WHERE created_at < now() - interval '2 days' LIMIT at_most);
    GET DIAGNOSTICS removed = ROW_COUNT; RETURN NEXT;
    what := 'invitations'; -- the e-mail address of somebody who never came
    DELETE FROM invitation i WHERE i.accepted_at IS NULL AND i.expires_at < now() - interval '30 days';
    GET DIAGNOSTICS removed = ROW_COUNT; RETURN NEXT;
    what := 'previews'; -- of files that nobody added; the file itself goes later, like every file that belongs to nothing
    DELETE FROM import_batch b WHERE b.status = 'PREVIEW' AND b.started_at < now() - interval '7 days';
    GET DIAGNOSTICS removed = ROW_COUNT; RETURN NEXT;
    what := 'simulated flights'; -- their legs go with them, and the line at the battery stays
    DELETE FROM simulated_flight f WHERE f.id IN (SELECT id FROM simulated_flight WHERE landed_at < now() - interval '30 days' LIMIT at_most);
    GET DIAGNOSTICS removed = ROW_COUNT; RETURN NEXT;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'aeris_app') THEN RETURN; END IF;
    REVOKE EXECUTE ON FUNCTION drones_in_the_air() FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION drones_in_the_air() TO aeris_app;
    REVOKE ALL ON simulated_flight, simulated_leg FROM aeris_app;
    GRANT SELECT, INSERT ON simulated_flight, simulated_leg TO aeris_app;
    GRANT UPDATE (landed_at) ON simulated_flight TO aeris_app;
END $$;
