package aeris.drones.internal;

import aeris.identity.api.Actor;
import aeris.parts.api.PartShort;
import aeris.shared.UuidV7;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * What is in which place of a drone, since when, and the line that each change leaves in its history. Whoever writes
 * here holds the drone, so the changes of one drone come one after the other.
 */
@Repository
public class PlaceStore {
    /** `category` is what belongs in the place that was asked for. Empty: the drone has no such place. */
    public record DroneNow(UUID id, String code, String status, long version, String category) {
        public boolean retired() {
            return status.equals("RETIRED");
        }
    }

    /** Who does it, and when it was done. `written` is later when somebody had no signal. */
    public record Entry(Actor by, Instant at, Instant written, String reason) {}

    /** The line in the history, and the version that the drone has from now on. */
    public record Line(UUID id, long version) {}

    private record Stay(UUID id, UUID part) {}

    /** The clock of a computer can go back a little. More than that is wrong, and a person has to look. */
    private static final Duration SMALL_STEP = Duration.ofMinutes(1);

    private final JdbcClient jdbc;

    PlaceStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Holds the drone until the end of the transaction. False: there is none. */
    public boolean hold(UUID drone) {
        return jdbc.sql("SELECT id FROM drone WHERE id = ? FOR NO KEY UPDATE")
                .param(drone)
                .query(UUID.class)
                .optional()
                .isPresent();
    }

    public Instant clock() {
        return jdbc.sql("SELECT clock_timestamp()")
                .query((r, n) -> r.getTimestamp(1).toInstant())
                .single();
    }

    /** The newest moment that the history of this drone speaks of. */
    public Instant last(UUID drone) {
        Timestamp last =
                jdbc.sql(
                                """
                                SELECT max(at) FROM (SELECT max(effective_at) AS at FROM lifecycle_event WHERE drone_id = :drone
                                    UNION ALL SELECT max(greatest(valid_from, valid_to)) FROM component_installation WHERE drone_id = :drone) known
                                """)
                        .param("drone", drone)
                        .query((r, n) -> Optional.ofNullable(r.getTimestamp(1)))
                        .single()
                        .orElse(null);
        return last == null ? null : last.toInstant();
    }

    /** This moment, as the history of the drone can take it: always after everything that stands there. */
    public Instant now(UUID drone) {
        Instant clock = clock();
        Instant last = last(drone);
        if (last == null || clock.isAfter(last)) return clock;
        if (last.isAfter(clock.plus(SMALL_STEP)))
            throw new IllegalStateException(
                    "The clock of the database says " + clock + ", and a drone was changed later");
        return last.plusNanos(1000);
    }

    public Optional<DroneNow> drone(UUID id, String slot) {
        return jdbc.sql(
                        """
                        SELECT d.id, d.public_code, d.status, d.lifecycle_version, s.expected_category
                          FROM drone d LEFT JOIN product_slot_definition s ON s.product_model_id = d.product_model_id AND s.slot_code = ? WHERE d.id = ?
                        """)
                .params(Arrays.asList(slot, id))
                .query(PlaceStore::droneNow)
                .optional();
    }

    /** The drone that a part is in, with the name of its place there as `category`. Empty when it lies on a shelf. */
    public Optional<DroneNow> around(UUID part) {
        return jdbc.sql(
                        """
                        SELECT d.id, d.public_code, d.status, d.lifecycle_version, i.slot_code
                          FROM component_installation i JOIN drone d ON d.id = i.drone_id WHERE i.component_instance_id = ? AND i.valid_to IS NULL
                        """)
                .param(part)
                .query(PlaceStore::droneNow)
                .optional();
    }

    private static DroneNow droneNow(ResultSet r, int n) throws SQLException {
        return new DroneNow(
                r.getObject(1, UUID.class),
                r.getString(2),
                r.getString(3),
                r.getLong(4),
                r.getString(5));
    }

    public Optional<PartShort> inside(UUID drone, String slot) {
        return stay(drone, slot).map(stay -> named(stay.part()));
    }

    /** Every place with something in it, and what that is. */
    public Map<String, UUID> filled(UUID drone) {
        Map<String, UUID> filled = new LinkedHashMap<>();
        jdbc.sql(
                        "SELECT slot_code, component_instance_id FROM component_installation WHERE drone_id = ? AND valid_to IS NULL ORDER BY slot_code")
                .param(drone)
                .query(r -> {
                    filled.put(r.getString(1), r.getObject(2, UUID.class));
                });
        return filled;
    }

    public PartShort named(UUID part) {
        return jdbc.sql(
                        "SELECT p.public_code, p.serial_number, t.name, t.category FROM component_instance p JOIN component_type t ON t.id = p.component_type_id WHERE p.id = ?")
                .param(part)
                .query((r, n) ->
                        new PartShort(
                                part,
                                r.getString(1),
                                r.getString(2),
                                r.getString(3),
                                r.getString(4)))
                .single();
    }

    /** From now on `part` is in this place, and whatever was there is out. Without a part, the place is empty. */
    public Line fill(UUID drone, String slot, UUID part, Entry entry) {
        long version = nextVersion(drone);
        Stay out = stay(drone, slot).orElse(null);
        if (out != null) {
            jdbc.sql(
                            "UPDATE component_installation SET valid_to = ?, removed_lifecycle_version = ? WHERE id = ?")
                    .params(Timestamp.from(entry.at()), version, out.id())
                    .update();
        }
        UUID in = part == null ? null : UuidV7.generate();
        if (in != null)
            jdbc.sql(
                            """
                            INSERT INTO component_installation (id, drone_id, component_instance_id, slot_code, valid_from, installed_lifecycle_version)
                            VALUES (?, ?, ?, ?, ?, ?)
                            """)
                    .params(in, drone, part, slot, Timestamp.from(entry.at()), version)
                    .update();
        String what =
                out == null
                        ? "COMPONENT_INSTALLED"
                        : in == null ? "COMPONENT_REMOVED" : "COMPONENT_REPLACED";
        UUID line = write(drone, version, what, entry);
        if (out != null && in != null)
            jdbc.sql(
                            """
                            INSERT INTO replacement_event (lifecycle_event_id, drone_id, slot_code, removed_component_instance_id, installed_component_instance_id,
                                removed_installation_id, installed_installation_id, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                            """)
                    .params(
                            Arrays.asList(
                                    line,
                                    drone,
                                    slot,
                                    out.part(),
                                    part,
                                    out.id(),
                                    in,
                                    entry.reason()))
                    .update();
        else if (out != null)
            jdbc.sql(
                            "INSERT INTO removal_event (lifecycle_event_id, drone_id, slot_code, removed_component_instance_id, removed_installation_id, reason) VALUES (?, ?, ?, ?, ?, ?)")
                    .params(Arrays.asList(line, drone, slot, out.part(), out.id(), entry.reason()))
                    .update();
        return new Line(line, version);
    }

    /** Somebody worked on the drone, or on what is in one of its places. `entry.reason` says what was done. */
    public Line maintained(UUID drone, String slot, String kind, Entry entry) {
        long version = nextVersion(drone);
        UUID line = write(drone, version, "MAINTENANCE_RECORDED", entry);
        Stay stay = slot == null ? null : stay(drone, slot).orElseThrow();
        jdbc.sql(
                        """
                        INSERT INTO maintenance_event (lifecycle_event_id, drone_id, component_installation_id, component_instance_id, slot_code, maintenance_type, description, performed_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """)
                .params(
                        Arrays.asList(
                                line,
                                drone,
                                stay == null ? null : stay.id(),
                                stay == null ? null : stay.part(),
                                slot,
                                kind,
                                entry.reason(),
                                Timestamp.from(entry.at())))
                .update();
        return new Line(line, version);
    }

    /** Since when the part in this place is there. Empty: there is none. */
    public Optional<Instant> filledSince(UUID drone, String slot) {
        return jdbc.sql(
                        "SELECT valid_from FROM component_installation WHERE drone_id = ? AND slot_code = ? AND valid_to IS NULL")
                .params(drone, slot)
                .query((r, n) -> r.getTimestamp(1).toInstant())
                .optional();
    }

    /** Since when the drone belongs to whom it belongs to now. */
    public Instant ownedSince(UUID drone) {
        return jdbc.sql(
                        "SELECT valid_from FROM drone_custody WHERE drone_id = ? AND valid_to IS NULL")
                .param(drone)
                .query((r, n) -> r.getTimestamp(1).toInstant())
                .single();
    }

    private Optional<Stay> stay(UUID drone, String slot) {
        return jdbc.sql(
                        "SELECT id, component_instance_id FROM component_installation WHERE drone_id = ? AND slot_code = ? AND valid_to IS NULL")
                .params(drone, slot)
                .query((r, n) -> new Stay(r.getObject(1, UUID.class), r.getObject(2, UUID.class)))
                .optional();
    }

    private long nextVersion(UUID drone) {
        return jdbc.sql(
                        "UPDATE drone SET lifecycle_version = lifecycle_version + 1 WHERE id = ? RETURNING lifecycle_version")
                .param(drone)
                .query(Long.class)
                .single();
    }

    private UUID write(UUID drone, long version, String what, Entry entry) {
        UUID line = UuidV7.generate();
        jdbc.sql(
                        """
                        INSERT INTO lifecycle_event (id, drone_id, lifecycle_version, event_type, effective_at, recorded_at, actor_issuer, actor_subject, correlation_id)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """)
                .params(
                        line,
                        drone,
                        version,
                        what,
                        Timestamp.from(entry.at()),
                        Timestamp.from(entry.written()),
                        entry.by().issuer(),
                        entry.by().subject(),
                        UuidV7.generate())
                .update();
        return line;
    }
}
