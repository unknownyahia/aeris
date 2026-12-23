package aeris.testing;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Things to test with, written directly into the throwaway database: battery models, batteries, drones and what was
 * built in when. The rules of the database still hold.
 */
public final class Workshop {
    public static final UUID DRONE_MODEL = UUID.fromString("0199b3d1-0000-7000-8000-000000000001");
    private final JdbcClient admin;

    public Workshop(JdbcClient admin) {
        this.admin = admin;
    }

    private static String mark() {
        return UUID.randomUUID().toString().substring(0, 8).toUpperCase();
    }

    /** A battery model of 41 Ah and 51.8 V. */
    public UUID model() {
        return model("41");
    }

    public UUID model(String capacityAh) {
        UUID type = type("BATTERY");
        BigDecimal ah = new BigDecimal(capacityAh);
        admin.sql(
                        """
                        WITH m AS (INSERT INTO battery_model (component_type_id, chemistry, nominal_voltage_v, rated_capacity_ah, rated_energy_wh, mass_kg, expected_cycles)
                                   VALUES (?, 'LIPO', 51.8, ?, ?, 14.7, 1000) RETURNING component_type_id)
                        INSERT INTO battery_model_source (component_type_id, field, document, stated_as, source_url, retrieved_on)
                        SELECT component_type_id, f, 'Data sheet, page 1', 'as written', 'https://halden.example/hx-41.pdf', '2026-01-05'
                          FROM m, unnest(ARRAY['chemistry', 'nominalVoltageV', 'ratedCapacityAh', 'ratedEnergyWh', 'massKg', 'expectedCycles']) f
                        """)
                .params(type, ah, ah.multiply(new BigDecimal("51.8")))
                .update();
        return type;
    }

    /** A type of part without any facts about it. */
    public UUID type(String category) {
        UUID type = UUID.randomUUID();
        admin.sql(
                        "INSERT INTO component_type (id, type_code, name, category, manufacturer, manufacturer_part_number) VALUES (?, ?, ?, ?, 'Halden', 'HX-41')")
                .params(type, "TYPE-" + mark(), "Halden HX-41 " + mark(), category)
                .update();
        return type;
    }

    public UUID part(UUID organisation, UUID type) {
        return part(organisation, type, "BAT-" + mark(), Instant.parse("2025-01-01T00:00:00Z"));
    }

    public UUID part(UUID organisation, UUID type, String code, Instant since) {
        UUID part = UUID.randomUUID();
        Timestamp from = Timestamp.from(since);
        admin.sql(
                        "INSERT INTO component_instance (id, public_code, component_type_id, serial_number, status, created_at) VALUES (?, ?, ?, ?, 'AVAILABLE', ?)")
                .params(part, code, type, "SN-" + mark(), from)
                .update();
        admin.sql(
                        "INSERT INTO part_custody (id, component_instance_id, owner_organisation_id, holder_organisation_id, valid_from) VALUES (?, ?, ?, ?, ?)")
                .params(UUID.randomUUID(), part, organisation, organisation, from)
                .update();
        return part;
    }

    public UUID drone(UUID organisation) {
        UUID drone = UUID.randomUUID();
        Timestamp from = Timestamp.from(Instant.parse("2025-01-01T00:00:00Z"));
        admin.sql(
                        "INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at) VALUES (?, ?, ?, ?, 'ACTIVE', 1, ?)")
                .params(drone, DRONE_MODEL, "AX-" + mark(), "AXSN-" + mark(), from)
                .update();
        admin.sql(
                        "INSERT INTO drone_custody (id, drone_id, owner_organisation_id, valid_from) VALUES (?, ?, ?, ?)")
                .params(UUID.randomUUID(), drone, organisation, from)
                .update();
        return drone;
    }

    public UUID install(UUID part, UUID drone, Instant from) {
        return install(part, drone, "BATTERY_PRIMARY", from);
    }

    public UUID install(UUID part, UUID drone, String slot, Instant from) {
        UUID installation = UUID.randomUUID();
        admin.sql(
                        "INSERT INTO component_installation (id, drone_id, component_instance_id, slot_code, valid_from, installed_lifecycle_version) VALUES (?, ?, ?, ?, ?, 1)")
                .params(installation, drone, part, slot, Timestamp.from(from))
                .update();
        return installation;
    }

    public void remove(UUID installation, Instant until) {
        admin.sql(
                        "UPDATE component_installation SET valid_to = ?, removed_lifecycle_version = 2 WHERE id = ?")
                .params(Timestamp.from(until), installation)
                .update();
    }

    /** Lets a guest see one part until tomorrow. */
    public void share(UUID part, UUID from, UUID to, boolean canAddTests) {
        admin.sql(
                        """
                        INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, component_instance_id, can_add_evidence, can_change_parts, purpose, valid_to, granted_by)
                        SELECT ?, ?, ?, ?, ?, false, 'repair', now() + interval '1 day', person_id FROM membership WHERE organisation_id = ? AND role = 'OWNER' LIMIT 1
                        """)
                .params(UUID.randomUUID(), from, to, part, canAddTests, from)
                .update();
    }

    /** The body of a new test device with a certificate for one more year. */
    public static Map<String, Object> tester() {
        return Map.of(
                "kind",
                "BENCH_TESTER",
                "name",
                "Bench " + mark(),
                "calibratedUntil",
                LocalDate.now().plusYears(1).toString());
    }

    public static Map<String, Object> value(String property, Object value, String unit) {
        return Map.of("property", property, "value", value, "unit", unit);
    }

    /** Everything that CAP-TEST 0.1 asks for, with this capacity and plus or minus 0.4 Ah. */
    public static List<Map<String, Object>> values(double capacity) {
        return List.of(
                Map.of(
                        "property",
                        "DISCHARGE_CAPACITY",
                        "value",
                        capacity,
                        "unit",
                        "Ah",
                        "uncertainty",
                        0.4),
                value("DISCHARGE_ENERGY", 1761, "Wh"),
                value("DISCHARGE_CURRENT", 8.2, "A"),
                value("CUTOFF_VOLTAGE", 42, "V"),
                value("TEMPERATURE_START", 22.5, "degC"),
                value("TEMPERATURE_MAX", 31, "degC"));
    }

    public static Map<String, Object> capacityTest(UUID source, Instant at, double capacity) {
        return Map.of(
                "kind",
                "CAPACITY_TEST",
                "place",
                "ON_BENCH",
                "observedAt",
                at.toString(),
                "sourceId",
                source,
                "protocol",
                Map.of("code", "CAP-TEST", "version", "0.1"),
                "values",
                values(capacity));
    }
}
