package aeris.drones.internal;

import aeris.drones.api.DroneRegister.Names;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

/** Drones in the database. Its row rules decide which ones exist for this person, and its triggers write the history. */
@Repository
public class DroneStore {
    /** `own` is false for a guest with a permission. */
    public record Found(
            UUID model, String code, String serialNumber, UUID fleet, boolean inUse, boolean own) {}

    /** What a new drone needs besides its names. */
    public record Entry(UUID id, UUID event, Names names) {}

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    DroneStore(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public Instant now() {
        return jdbc.sql("SELECT clock_timestamp()")
                .query((r, n) -> r.getTimestamp(1).toInstant())
                .single();
    }

    public boolean modelExists(UUID model) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM product_model WHERE id = ? AND active)")
                .param(model)
                .query(Boolean.class)
                .single();
    }

    public boolean fleetExists(UUID fleet) {
        return jdbc.sql("SELECT EXISTS (SELECT 1 FROM fleet WHERE id = ?)")
                .param(fleet)
                .query(Boolean.class)
                .single();
    }

    /** The fleets that this person is limited to. Empty: no limit. */
    public List<UUID> fleetLimit() {
        return jdbc.sql("SELECT my_fleet_limit()").query(UUID.class).list();
    }

    /** Which of these codes has a drone of this organisation already? In small letters. */
    public List<String> takenCodes(List<String> codes, UUID except) {
        return jdbc.sql(
                        "SELECT lower(public_code) FROM drone WHERE coded_by = app_organisation() AND lower(public_code) = ANY (?) AND id IS DISTINCT FROM CAST(? AS uuid)")
                .params(
                        Arrays.asList(
                                codes.stream().map(String::toLowerCase).toArray(String[]::new),
                                except))
                .query(String.class)
                .list();
    }

    /** Which drones of this model carry one of these numbers, however it is written? The number, and the code of the drone. */
    public Map<String, String> takenNumbers(UUID model, List<String> numbers, UUID except) {
        return jdbc
                .sql(
                        """
                        SELECT n.asked, min(d.public_code) FROM unnest(CAST(? AS text[])) AS n (asked)
                          JOIN drone d ON d.product_model_id = ? AND plain_number(d.serial_number) = plain_number(n.asked) AND d.id IS DISTINCT FROM CAST(? AS uuid)
                         WHERE plain_number(n.asked) <> '' GROUP BY n.asked
                        """)
                .params(Arrays.asList(numbers.toArray(String[]::new), model, except))
                .query((r, n) -> Map.entry(r.getString(1), r.getString(2)))
                .list()
                .stream()
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    /** The database adds the owner and the seals. The first line of the history comes with each drone. */
    public void insert(
            List<Entry> drones,
            UUID model,
            UUID fleet,
            Instant now,
            String issuer,
            String subject) {
        String lines =
                json.writeValueAsString(
                        drones.stream()
                                .map(d ->
                                        Map.of(
                                                "id", d.id(),
                                                "event", d.event(),
                                                "code", d.names().code(),
                                                "number", d.names().serialNumber()))
                                .toList());
        jdbc.sql(
                        """
                        INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at, fleet_id)
                        SELECT x.id, :model, x.code, x.number, 'REGISTERED', 1, :now, CAST(:fleet AS uuid)
                          FROM jsonb_to_recordset(CAST(:lines AS jsonb)) AS x (id uuid, code text, number text)
                        """)
                .param("model", model)
                .param("now", java.sql.Timestamp.from(now))
                .param("fleet", fleet)
                .param("lines", lines)
                .update();
        jdbc.sql(
                        """
                        INSERT INTO lifecycle_event (id, drone_id, lifecycle_version, event_type, effective_at, recorded_at, actor_issuer, actor_subject, correlation_id)
                        SELECT x.event, x.id, 1, 'DRONE_REGISTERED', :now, :now, :issuer, :subject, gen_random_uuid()
                          FROM jsonb_to_recordset(CAST(:lines AS jsonb)) AS x (id uuid, event uuid)
                        """)
                .param("now", java.sql.Timestamp.from(now))
                .param("issuer", issuer)
                .param("subject", subject)
                .param("lines", lines)
                .update();
    }

    public Optional<Found> find(UUID drone) {
        return jdbc.sql(
                        """
                        SELECT product_model_id, public_code, serial_number, fleet_id, status <> 'RETIRED', owner_of_drone(id) = app_organisation()
                          FROM drone WHERE id = ? AND is_my_drone(id)
                        """)
                .param(drone)
                .query((r, n) ->
                        new Found(
                                r.getObject(1, UUID.class),
                                r.getString(2),
                                r.getString(3),
                                r.getObject(4, UUID.class),
                                r.getBoolean(5),
                                r.getBoolean(6)))
                .optional();
    }

    public long version(UUID drone) {
        return jdbc.sql("SELECT lifecycle_version FROM drone WHERE id = ?")
                .param(drone)
                .query(Long.class)
                .single();
    }

    /** What is in it at this moment, by code. */
    public List<String> inside(UUID drone) {
        return jdbc.sql(
                        "SELECT p.public_code FROM component_installation i JOIN component_instance p ON p.id = i.component_instance_id WHERE i.drone_id = ? AND i.valid_to IS NULL ORDER BY i.slot_code")
                .param(drone)
                .query(String.class)
                .list();
    }

    /** `reason` goes into the history that the database writes by itself. */
    public void change(UUID drone, Names names, UUID fleet, boolean inUse, String reason) {
        jdbc.sql("SELECT set_config('aeris.why', coalesce(CAST(? AS text), ''), true)")
                .param(reason)
                .query(String.class)
                .single();
        jdbc.sql(
                        """
                        UPDATE drone SET public_code = ?, serial_number = ?, fleet_id = CAST(? AS uuid), status = CASE WHEN NOT ? THEN 'RETIRED' WHEN status = 'RETIRED' THEN 'ACTIVE' ELSE status END,
                               lifecycle_version = lifecycle_version + 1 WHERE id = ?
                        """)
                .params(Arrays.asList(names.code(), names.serialNumber(), fleet, inUse, drone))
                .update();
    }
}
