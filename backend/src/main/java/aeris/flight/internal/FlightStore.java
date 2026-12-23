package aeris.flight.internal;

import aeris.flight.api.FlightNow;
import aeris.flight.api.Leg;
import aeris.flight.api.Leg.Doing;
import aeris.flight.api.Leg.Motion;
import aeris.flight.api.Leg.Place;
import aeris.flight.api.Leg.Why;
import aeris.identity.api.PersonShort;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Simulated flights in the database, one row for each leg. */
@Repository
public class FlightStore {
    /**
     * What the drone is made of at this moment.
     *
     * @param ours it belongs to the organisation that asks
     * @param demo and everything in that organisation is made up
     * @param empty places for a battery or a motor with nothing in them
     */
    public record Craft(
            UUID id,
            String code,
            boolean inUse,
            boolean ours,
            boolean demo,
            int empty,
            List<Battery> batteries) {}

    public record Battery(UUID id, String code) {}

    /** `landed` is empty while it is in the air. The pilot is empty for people of other organisations. */
    public record Flight(UUID id, UUID drone, PersonShort pilot, Instant tookOff, Instant landed) {}

    /** A drone in the air, and when something happens to it by itself. */
    public record Due(UUID drone, Instant until) {}

    private final JdbcClient jdbc;

    FlightStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Holds the drone until the end of the transaction, so two orders come one after the other. */
    public void hold(UUID drone) {
        jdbc.sql("SELECT id FROM drone WHERE id = ? FOR NO KEY UPDATE")
                .param(drone)
                .query(UUID.class)
                .optional();
    }

    public Optional<Craft> craft(UUID drone) {
        List<Battery> batteries = new ArrayList<>();
        int[] empty = new int[1];
        jdbc.sql(
                        """
                        SELECT s.expected_category, p.id, p.public_code
                          FROM drone d JOIN product_slot_definition s ON s.product_model_id = d.product_model_id AND s.expected_category IN ('BATTERY', 'MOTOR')
                          LEFT JOIN component_installation i ON i.drone_id = d.id AND i.slot_code = s.slot_code AND i.valid_to IS NULL
                          LEFT JOIN component_instance p ON p.id = i.component_instance_id
                         WHERE d.id = ? ORDER BY s.position, s.slot_code
                        """)
                .param(drone)
                .query(r -> {
                    if (r.getObject(2) == null) empty[0]++;
                    else if (r.getString(1).equals("BATTERY"))
                        batteries.add(new Battery(r.getObject(2, UUID.class), r.getString(3)));
                });
        return jdbc.sql(
                        """
                        SELECT d.id, d.public_code, d.status <> 'RETIRED', owner_of_drone(d.id) IS NOT DISTINCT FROM app_organisation(),
                               coalesce((SELECT o.demo FROM organisation o WHERE o.id = app_organisation()), false)
                          FROM drone d WHERE d.id = ? AND is_my_drone(d.id)
                        """)
                .param(drone)
                .query((r, n) ->
                        new Craft(
                                r.getObject(1, UUID.class),
                                r.getString(2),
                                r.getBoolean(3),
                                r.getBoolean(4),
                                r.getBoolean(5),
                                empty[0],
                                batteries))
                .optional();
    }

    /** The flight that goes on, or the last one. */
    public Optional<Flight> newest(UUID drone) {
        return jdbc.sql(
                        """
                        SELECT f.id, f.drone_id, f.pilot_id, w.display_name, f.took_off_at, f.landed_at FROM simulated_flight f
                          LEFT JOIN person w ON w.id = f.pilot_id AND owner_of_drone(f.drone_id) = app_organisation()
                         WHERE f.drone_id = ? ORDER BY f.took_off_at DESC, f.id DESC LIMIT 1
                        """)
                .param(drone)
                .query((r, n) ->
                        new Flight(
                                r.getObject(1, UUID.class),
                                r.getObject(2, UUID.class),
                                r.getString(4) == null
                                        ? null
                                        : new PersonShort(
                                                r.getObject(3, UUID.class), r.getString(4)),
                                r.getTimestamp(5).toInstant(),
                                r.getTimestamp(6) == null ? null : r.getTimestamp(6).toInstant()))
                .optional();
    }

    public boolean inTheAir(UUID drone) {
        return jdbc.sql(
                        "SELECT EXISTS (SELECT 1 FROM simulated_flight WHERE drone_id = ? AND landed_at IS NULL)")
                .param(drone)
                .query(Boolean.class)
                .single();
    }

    /** The newest legs of a flight, in the order in which they were flown. */
    public List<Leg> legs(UUID flight) {
        return jdbc.sql(
                        "SELECT * FROM simulated_leg WHERE flight_id = ? ORDER BY number DESC LIMIT ?")
                .params(flight, FlightNow.LONGEST)
                .query(FlightStore::leg)
                .list()
                .reversed();
    }

    public Leg first(UUID flight) {
        return jdbc.sql("SELECT * FROM simulated_leg WHERE flight_id = ? AND number = 1")
                .param(flight)
                .query(FlightStore::leg)
                .single();
    }

    public Leg last(UUID flight) {
        return jdbc.sql(
                        "SELECT * FROM simulated_leg WHERE flight_id = ? ORDER BY number DESC LIMIT 1")
                .param(flight)
                .query(FlightStore::leg)
                .single();
    }

    private static Leg leg(ResultSet r, int n) throws SQLException {
        String why = r.getString("why");
        Timestamp until = r.getTimestamp("until");
        return new Leg(
                r.getInt("number"),
                Doing.valueOf(r.getString("doing")),
                why == null ? null : Why.valueOf(why),
                r.getTimestamp("since").toInstant(),
                until == null ? null : until.toInstant(),
                new Place(
                        r.getDouble("east"),
                        r.getDouble("north"),
                        r.getDouble("height"),
                        r.getDouble("heading")),
                new Motion(
                        r.getDouble("forward"),
                        r.getDouble("sideways"),
                        r.getDouble("up"),
                        r.getDouble("turn")),
                r.getDouble("charge"),
                r.getDouble("drain"));
    }

    public void begin(UUID flight, UUID drone, UUID pilot, Instant now) {
        jdbc.sql(
                        "INSERT INTO simulated_flight (id, drone_id, pilot_id, took_off_at) VALUES (?, ?, ?, ?)")
                .params(flight, drone, pilot, Timestamp.from(now))
                .update();
    }

    public void add(UUID flight, Leg leg) {
        jdbc.sql(
                        """
                        INSERT INTO simulated_leg (flight_id, number, doing, why, since, until, east, north, height, heading, forward, sideways, up, turn, charge, drain)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """)
                .params(
                        Arrays.asList(
                                flight,
                                leg.number(),
                                leg.doing().name(),
                                leg.why() == null ? null : leg.why().name(),
                                Timestamp.from(leg.since()),
                                leg.until() == null ? null : Timestamp.from(leg.until()),
                                leg.place().east(),
                                leg.place().north(),
                                leg.place().height(),
                                leg.place().heading(),
                                leg.motion().forward(),
                                leg.motion().sideways(),
                                leg.motion().up(),
                                leg.motion().turn(),
                                leg.charge(),
                                leg.drain()))
                .update();
    }

    public void end(UUID flight, Instant landed) {
        jdbc.sql("UPDATE simulated_flight SET landed_at = ? WHERE id = ?")
                .params(Timestamp.from(landed), flight)
                .update();
    }

    /** Every drone in the air, of all organisations. */
    public List<Due> inTheAir() {
        return jdbc.sql("SELECT drone, until FROM drones_in_the_air()")
                .query((r, n) -> new Due(r.getObject(1, UUID.class), r.getTimestamp(2).toInstant()))
                .list();
    }
}
