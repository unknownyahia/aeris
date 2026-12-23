package aeris.passport;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The passport of one battery: whoever has the battery sees it, and nobody else. */
class BatteryPassportApiTest extends ApiTest {
    private static final Instant NOW = Instant.now().truncatedTo(ChronoUnit.SECONDS);

    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID model;
    private UUID battery;
    private String serial;
    private String address;

    @BeforeEach
    void aNewBattery() {
        workshop = new Workshop(admin);
        owner = person("Paula Passport");
        organisation = organisation(owner, "Passport Drones");
        model = workshop.model();
        serial = "SN-" + UUID.randomUUID();
        Answer part =
                as(owner)
                        .post(
                                "/parts",
                                Map.of(
                                        "typeId",
                                        model,
                                        "identifiers",
                                        List.of(Map.of("scheme", "MAKER_SERIAL", "value", serial)),
                                        "battery",
                                        Map.of(
                                                "manufacturedMonth",
                                                "2025-03",
                                                "manufacturedPlace",
                                                "Halden, Norway",
                                                "firstUsedOn",
                                                "2025-06-17")))
                        .expect(201);
        battery = part.id();
        address = part.text("labels.0.url");
    }

    private Answer passport() {
        return as(owner).get("/parts/" + battery + "/passport").expect(200);
    }

    private static JsonNode fact(Answer passport, int number) {
        return passport.at("facts")
                .valueStream()
                .filter(f -> f.path("number").asInt() == number)
                .findFirst()
                .orElseThrow();
    }

    private void add(String kind, UUID source, Instant at, List<Map<String, Object>> values) {
        as(owner)
                .post(
                        "/parts/" + battery + "/evidence",
                        Map.of(
                                "kind",
                                kind,
                                "place",
                                "ON_BENCH",
                                "observedAt",
                                at.toString(),
                                "sourceId",
                                source,
                                "values",
                                values))
                .expect(201);
    }

    @Test
    void itSaysWhatIsKnownAndWhatIsMissing() {
        Answer passport = passport();
        assertEquals(address, passport.text("address"));
        assertTrue(passport.at("needed").asBoolean(), "nobody has decided the class");
        assertEquals(
                java.util.stream.IntStream.rangeClosed(1, 50).boxed().toList(),
                passport.at("facts").valueStream().map(f -> f.path("number").asInt()).toList());

        assertTrue(fact(passport, 7).path("known").asBoolean(), "the weight");
        assertEquals("MODEL", fact(passport, 7).path("about").asString());
        assertEquals("AUTHORITY", fact(passport, 35).path("access").asString());
        assertFalse(fact(passport, 14).path("known").asBoolean(), "the carbon footprint");
        assertEquals(serial, fact(passport, 4).at("/values/0/text").asString());
        assertEquals("2025-03", fact(passport, 6).at("/values/0/text").asString());
        assertEquals("ORIGINAL", fact(passport, 40).at("/values/0/text").asString());
        assertFalse(fact(passport, 43).path("known").asBoolean(), "nobody has read the cycles");
        assertFalse(fact(passport, 50).path("needed").asBoolean(), "it has no second life");
    }

    @Test
    void theNewestTestCountsAndTheOldestSaysWhatItWasWhenNew() {
        UUID bench = as(owner).post("/sources", tester()).expect(201).id();
        add(
                "RESISTANCE_TEST",
                bench,
                NOW.minusSeconds(200),
                List.of(value("PACK_RESISTANCE", 18, "mOhm"), value("CYCLE_COUNT", 3, "cycles")));
        add(
                "RESISTANCE_TEST",
                bench,
                NOW.minusSeconds(100),
                List.of(value("PACK_RESISTANCE", 21, "mOhm"), value("CYCLE_COUNT", 9, "cycles")));
        Answer passport = passport();
        assertEquals(18, fact(passport, 36).at("/values/0/number").asInt());
        assertEquals("PACK_RESISTANCE", fact(passport, 36).at("/values/0/property").asString());
        assertEquals(21, fact(passport, 38).at("/values/0/number").asInt());
        JsonNode cycles = fact(passport, 43).at("/values/0");
        assertEquals(9, cycles.path("number").asInt());
        assertEquals("cycles", cycles.path("unit").asString());
        assertEquals("MEASURED", cycles.path("basis").asString());
        as(owner).get("/evidence/" + cycles.path("evidenceId").asString()).expect(200);
    }

    /** A flight that never happened must not hide what somebody has measured. */
    @Test
    void aSimulatedValueIsOnlyTheLastChoice() {
        UUID bench = as(owner).post("/sources", tester()).expect(201).id();
        admin.sql(
                        """
                        WITH s AS (INSERT INTO evidence_source (id, organisation_id, kind, name) VALUES (gen_random_uuid(), ?, 'SIMULATOR', 'Simulated flights') RETURNING id, organisation_id),
                             e AS (INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, idempotency_key, request_sha256)
                                   SELECT gen_random_uuid(), ?, 'FLIGHT_SUMMARY', 'SIMULATED', 'ON_SHELF', now(), organisation_id, id, 'flight', repeat('0', 64) FROM s RETURNING id)
                        INSERT INTO evidence_value (evidence_id, property_code, value) SELECT id, 'TEMPERATURE_MAX', 44 FROM e
                        """)
                .params(organisation, battery)
                .update();
        assertEquals("SIMULATED", fact(passport(), 46).at("/values/0/basis").asString());
        add(
                "RESISTANCE_TEST",
                bench,
                NOW.minusSeconds(500),
                List.of(
                        value("PACK_RESISTANCE", 18, "mOhm"),
                        value("TEMPERATURE_MAX", 25, "degC")));
        JsonNode value = fact(passport(), 46).at("/values/0");
        assertEquals("MEASURED", value.path("basis").asString());
        assertEquals(25, value.path("number").asInt());
    }

    @Test
    void theFilesCarryTheAddressOfTheLabel() {
        String path = "/parts/" + battery + "/passport/file?form=";
        Answer shell = as(owner).get(path + "AAS").expect(200);
        assertEquals(
                address, shell.text("assetAdministrationShells.0.assetInformation.globalAssetId"));
        assertEquals("BatteryNameplate", shell.text("submodels.0.idShort"));
        var file = as(owner).download(path + "JSON_LD");
        assertEquals(200, file.statusCode());
        assertEquals(
                "application/ld+json", file.headers().firstValue("Content-Type").orElseThrow());
        String name = file.headers().firstValue("Content-Disposition").orElseThrow();
        assertTrue(name.startsWith("attachment") && name.contains("-passport.jsonld"), name);
        JsonNode linked =
                JsonMapper.shared().readTree(new String(file.body(), StandardCharsets.UTF_8));
        assertEquals(address, linked.path("@id").asString());
        assertEquals(serial, linked.at("/BatteryNameplate/SerialNumber").asString());
        as(owner).get(path + "PDF").refused(400, "BAD_REQUEST");
        as(owner).get("/parts/" + battery + "/passport/file").refused(400, "BAD_REQUEST");
    }

    @Test
    void onlyWhoeverHasTheBatterySeesIt() {
        String page = "/parts/" + battery + "/passport";
        Person technician = member(as(owner), "Tina Technician", "TECHNICIAN");
        as(technician).get(page).expect(200);
        as(technician).get(page + "/file?form=AAS").refused(403, "PERMISSION_MISSING");
        Person auditor = member(as(owner), "Adam Auditor", "AUDITOR");
        as(auditor).get(page + "/file?form=AAS").expect(200);

        Person stranger = person("Stefan Stranger");
        UUID buyer = organisation(stranger, "Buyer");
        as(stranger).get(page).refused(404, "NOT_FOUND");
        as(stranger).get(page + "/file?form=AAS").refused(404, "NOT_FOUND");
        String version = as(owner).get("/parts/" + battery).expect(200).version();
        as(owner)
                .seen(version)
                .post(
                        "/parts/" + battery + "/transfer",
                        Map.of("newOwnerId", buyer, "reason", "Sold"))
                .expect(204);
        as(stranger).get(page).expect(200);
        as(owner).get(page).refused(404, "NOT_FOUND");
        as(owner).get(page + "/file?form=JSON_LD").refused(404, "NOT_FOUND");
    }

    @Test
    void aMotorHasNoPassport() {
        UUID motor = workshop.part(organisation, workshop.type("MOTOR"));
        as(owner).get("/parts/" + motor + "/passport").refused(422, "WRONG_PART_CATEGORY");
    }

    /** Nobody has entered the facts of the model: the passport is there and says that all of them are missing. */
    @Test
    void aModelWithoutFacts() {
        UUID part =
                as(owner)
                        .post(
                                "/parts",
                                Map.of(
                                        "typeId",
                                        workshop.type("BATTERY"),
                                        "identifiers",
                                        List.of(),
                                        "noNumberReason",
                                        "The plate is gone"))
                        .expect(201)
                        .id();
        Answer passport = as(owner).get("/parts/" + part + "/passport").expect(200);
        assertEquals(
                List.of(3),
                passport.at("facts")
                        .valueStream()
                        .filter(f -> f.path("about").asString().equals("MODEL"))
                        .filter(f -> f.path("known").asBoolean())
                        .map(f -> f.path("number").asInt())
                        .toList(),
                "only the number of the maker");
    }
}
