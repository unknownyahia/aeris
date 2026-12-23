package aeris.evidence;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

/** Testing a battery, on the bench and anywhere else. */
class EvidenceApiTest extends ApiTest {
    private static final Instant NOW = Instant.now().truncatedTo(ChronoUnit.SECONDS);

    private static final ObjectMapper JSON = new ObjectMapper();
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID battery;
    private UUID bench;

    @BeforeEach
    void aWorkshopWithOneBattery() {
        workshop = new Workshop(admin);
        owner = person("Owner of the workshop");
        organisation = organisation(owner, "Workshop");
        battery = workshop.part(organisation, workshop.model());
        bench = as(owner).post("/sources", tester()).expect(201).id();
    }

    private void anExpertHasCheckedTheProtocol() {
        as(owner)
                .post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .expect(200);
    }

    private static Instant daysAgo(int days) {
        return NOW.minus(days, ChronoUnit.DAYS);
    }

    private Answer add(UUID part, Object test) {
        return as(owner).post("/parts/" + part + "/evidence", test).expect(201);
    }

    @Test
    void aLooseBatteryIsTestedAndTheHealthIsThereAtOnce() {
        anExpertHasCheckedTheProtocol();
        Answer added = add(battery, capacityTest(bench, daysAgo(2), 34.0));
        assertEquals("MEASURED", added.text("evidence.basis"));
        assertEquals("VALID", added.text("health.status"));
        assertEquals("82.9", added.text("health.retentionPercent"));
        assertEquals("1.0", added.text("health.uncertaintyPercent"));
        assertEquals("GOOD", added.text("health.word"));
        assertTrue(added.at("evidence.droneId").isNull());

        Answer part = as(owner).get("/parts/" + battery).expect(200);
        assertEquals("82.9", part.text("health.retentionPercent"));
        assertEquals("IN_STOCK", part.text("where.state"));
        assertEquals("\"1\"", part.version());
        Answer results = as(owner).get("/parts/" + battery + "/assessments").expect(200);
        assertEquals(1, results.at("items").size());
        assertEquals(added.text("evidence.id"), results.text("items.0.evidenceIds.0"));
        assertEquals("41", results.text("items.0.inputs.ratedCapacityAh"));
        String id = results.text("items.0.id");
        assertEquals(
                id, as(owner).get("/assessments/" + id).expect(200).text("health.assessmentId"));
    }

    /** Whoever connects a program to AERIS reads this answer, and not the code. */
    @Test
    void whateverIsMissingIsNamed() {
        Answer refused =
                as(owner)
                        .post(
                                "/parts/" + battery + "/evidence",
                                Map.of("kind", "INSPECTION", "observedAt", NOW.toString()))
                        .refused(400, "BAD_REQUEST");
        assertEquals(
                List.of("place", "values"),
                refused.at("problems")
                        .valueStream()
                        .map(p -> p.get("field").asString())
                        .sorted()
                        .toList());
    }

    @Test
    void aTestStaysTheSameWhateverHappensToTheBatteryLater() {
        anExpertHasCheckedTheProtocol();
        String loose = add(battery, capacityTest(bench, daysAgo(40), 36.0)).text("evidence.id");
        UUID first = workshop.drone(organisation);
        UUID second = workshop.drone(organisation);
        UUID installation = workshop.install(battery, first, daysAgo(30));
        String flying = add(battery, capacityTest(bench, daysAgo(20), 35.0)).text("evidence.id");
        workshop.remove(installation, daysAgo(10));
        workshop.install(battery, second, daysAgo(5));
        String later = add(battery, capacityTest(bench, daysAgo(1), 34.0)).text("evidence.id");

        Answer list = as(owner).get("/parts/" + battery + "/evidence").expect(200);
        assertEquals(later, list.text("items.0.id"));
        assertEquals(second.toString(), list.text("items.0.droneId"));
        assertEquals(flying, list.text("items.1.id"));
        assertEquals(first.toString(), list.text("items.1.droneId"));
        assertEquals(loose, list.text("items.2.id"));
        assertTrue(list.at("items.2.droneId").isNull());
        Answer part = as(owner).get("/parts/" + battery).expect(200);
        assertEquals("INSTALLED", part.text("where.state"));
        assertEquals(second.toString(), part.text("where.drone.id"));
        assertEquals(
                List.of("INSTALLED", "IN_STOCK", "INSTALLED", "IN_STOCK"),
                part.at("stays").valueStream().map(s -> s.path("state").asString()).toList());
        assertEquals("82.9", part.text("health.retentionPercent"));
    }

    @Test
    void withADraftProtocolThereIsNoResultUntilAnExpertHasSigned() {
        Answer added = add(battery, capacityTest(bench, daysAgo(1), 34.0));
        assertEquals("INSUFFICIENT_DATA", added.text("health.status"));
        assertEquals("PROTOCOL_NOT_ACTIVE", added.text("health.reasons.0"));
        assertTrue(added.at("health.retentionPercent").isNull());
        assertEquals("34", added.text("health.capacityAh"), "the number itself is not hidden");

        anExpertHasCheckedTheProtocol();
        Answer part = as(owner).get("/parts/" + battery).expect(200);
        assertEquals("82.9", part.text("health.retentionPercent"));
        Answer results = as(owner).get("/parts/" + battery + "/assessments").expect(200);
        assertEquals(2, results.at("items").size());
        assertEquals(results.text("items.0.id"), results.text("items.1.replacedBy"));
        assertTrue(results.at("items.0.replacedBy").isNull());

        // What one organisation trusts means nothing for another one.
        Person other = person("Other owner");
        UUID theirs = organisation(other, "Other workshop");
        assertEquals("DRAFT", as(other).get("/test-protocols").expect(200).text("items.0.status"));
        UUID tester = as(other).post("/sources", tester()).expect(201).id();
        UUID part2 = workshop.part(theirs, workshop.model());
        assertEquals(
                "PROTOCOL_NOT_ACTIVE",
                as(other)
                        .post("/parts/" + part2 + "/evidence", capacityTest(tester, daysAgo(1), 34))
                        .expect(201)
                        .text("health.reasons.0"));
        // Twice is the same as once, and the first name stays.
        Answer again =
                as(owner)
                        .post(
                                "/test-protocols/CAP-TEST:0.1/activation",
                                Map.of("reviewedBy", "Somebody else", "reviewedOn", "2026-02-01"))
                        .expect(200);
        assertEquals("Dr. Test", again.text("reviewedBy"));
        as(owner)
                .post(
                        "/test-protocols/CAP-TEST:9.9/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .refused(404, "NOT_FOUND");
    }

    @Test
    void theSameRequestTwiceIsOneTest() {
        var test = capacityTest(bench, daysAgo(1), 34.0);
        var caller = as(owner).with("Idempotency-Key", "one-key-for-one-test");
        String first =
                caller.post("/parts/" + battery + "/evidence", test)
                        .expect(201)
                        .text("evidence.id");
        String second =
                caller.post("/parts/" + battery + "/evidence", test)
                        .expect(201)
                        .text("evidence.id");
        assertEquals(first, second);
        caller.post("/parts/" + battery + "/evidence", capacityTest(bench, daysAgo(1), 35.0))
                .refused(409, "IDEMPOTENCY_CONFLICT");
        assertEquals(
                1, as(owner).get("/parts/" + battery + "/evidence").expect(200).at("items").size());
    }

    @Test
    void everyMistakeIsNamedInOneAnswer() {
        Map<String, Object> wrong =
                new LinkedHashMap<>(capacityTest(UUID.randomUUID(), NOW.plusSeconds(3600), 34));
        wrong.put(
                "values",
                List.of(value("DISCHARGE_CAPACITY", 34000, "mAh"), value("COLOUR", 1, "x")));
        Answer refused =
                as(owner)
                        .post("/parts/" + battery + "/evidence", wrong)
                        .refused(422, "SOURCE_REQUIRED");
        List<String> codes =
                refused.at("problems")
                        .valueStream()
                        .map(p -> p.path("code").asString())
                        .sorted()
                        .distinct()
                        .toList();
        assertEquals(
                List.of(
                        "FUTURE_OBSERVATION",
                        "SOURCE_REQUIRED",
                        "UNCERTAINTY_REQUIRED",
                        "UNIT_MISMATCH",
                        "UNKNOWN_PROPERTY",
                        "VALUE_MISSING"),
                codes);
        assertEquals(
                0, as(owner).get("/parts/" + battery + "/evidence").expect(200).at("items").size());
    }

    @Test
    void somebodyElsesBatteryDoesNotExist() {
        Person stranger = person("Stranger");
        organisation(stranger, "Elsewhere");
        UUID theirBench = as(stranger).post("/sources", tester()).expect(201).id();
        as(stranger)
                .post("/parts/" + battery + "/evidence", capacityTest(theirBench, daysAgo(1), 34))
                .refused(404, "NOT_FOUND");
        // Nor can anybody use the tester of somebody else.
        as(owner)
                .post("/parts/" + battery + "/evidence", capacityTest(theirBench, daysAgo(1), 34))
                .refused(422, "SOURCE_REQUIRED");
    }

    @Test
    void aShopTestsABatteryThatWasSharedWithIt() {
        anExpertHasCheckedTheProtocol();
        Person mechanic = person("Mechanic");
        UUID shop = organisation(mechanic, "Al Wakra Drone Repair");
        UUID theirBench = as(mechanic).post("/sources", tester()).expect(201).id();
        var test = capacityTest(theirBench, daysAgo(1), 30.0);
        workshop.share(battery, organisation, shop, false);
        as(mechanic).get("/parts/" + battery).expect(200);
        as(mechanic)
                .post("/parts/" + battery + "/evidence", test)
                .refused(403, "PERMISSION_MISSING");
        workshop.share(battery, organisation, shop, true);
        Answer added = as(mechanic).post("/parts/" + battery + "/evidence", test).expect(201);
        assertEquals(
                "PROTOCOL_NOT_ACTIVE", added.text("health.reasons.0"), "in the shop's own eyes");
        Answer seen = as(owner).get("/parts/" + battery + "/evidence").expect(200);
        assertEquals("Al Wakra Drone Repair", seen.text("items.0.organisation.name"));
        assertTrue(seen.at("items.0.person").isNull(), "the names of other people stay with them");
        // The guest does not see in which drone the battery flies.
        workshop.install(battery, workshop.drone(organisation), daysAgo(0));
        Answer guest = as(mechanic).get("/parts/" + battery).expect(200);
        assertTrue(guest.at("where.drone").isMissingNode());
        assertEquals("Workshop", guest.text("owner.name"));
    }

    @Test
    void aTesterCanBeRenewedAndSwitchedOff() {
        anExpertHasCheckedTheProtocol();
        Map<String, Object> old = new LinkedHashMap<>(tester());
        old.put("calibratedUntil", LocalDate.now().minusDays(10).toString());
        UUID late = as(owner).post("/sources", old).expect(201).id();
        Answer added = add(battery, capacityTest(late, daysAgo(1), 34));
        assertEquals("CALIBRATION_ENDED", added.text("evidence.warnings.0"));
        assertEquals("SOURCE_NOT_CALIBRATED", added.text("health.reasons.0"));
        // A new certificate does not make an old test right.
        String until = LocalDate.now().plusYears(1).toString();
        assertEquals(
                until,
                as(owner)
                        .patch("/sources/" + late, Map.of("calibratedUntil", until))
                        .expect(200)
                        .text("calibratedUntil"));
        assertEquals(
                "INSUFFICIENT_DATA",
                as(owner).get("/parts/" + battery).expect(200).text("health.status"));
        as(owner).patch("/sources/" + late, Map.of("active", false)).expect(200);
        as(owner)
                .post("/parts/" + battery + "/evidence", capacityTest(late, daysAgo(0), 34))
                .refused(422, "SOURCE_SWITCHED_OFF");
        as(owner)
                .post("/sources", Map.of("kind", "SIMULATOR", "name", "Pretender"))
                .refused(400, "BAD_REQUEST");
    }

    @Test
    void whatAPersonOnlyReportsDoesNotCountAsMeasured() {
        UUID person =
                as(owner)
                        .post("/sources", Map.of("kind", "PERSON", "name", "By hand"))
                        .expect(201)
                        .id();
        Map<String, Object> said =
                Map.of(
                        "kind",
                        "CAPACITY_TEST",
                        "place",
                        "ON_SHELF",
                        "observedAt",
                        daysAgo(1).toString(),
                        "sourceId",
                        person,
                        "values",
                        values(34));
        Answer added = add(battery, said);
        assertEquals("DECLARED", added.text("evidence.basis"));
        assertEquals("NO_MEASURED_CAPACITY", added.text("health.reasons.0"));
        Answer looked =
                add(
                        battery,
                        Map.of(
                                "kind",
                                "INSPECTION",
                                "place",
                                "ON_SHELF",
                                "observedAt",
                                daysAgo(0).toString(),
                                "sourceId",
                                person,
                                "note",
                                "No swelling, one scratch on the case",
                                "values",
                                List.of()));
        assertEquals("MEASURED", looked.text("evidence.basis"));
    }

    @Test
    void anOldResultStaysVisibleAndIsMarked() {
        anExpertHasCheckedTheProtocol();
        add(battery, capacityTest(bench, daysAgo(200), 34));
        Answer part = as(owner).get("/parts/" + battery).expect(200);
        assertEquals("82.9", part.text("health.retentionPercent"));
        assertEquals("TEST_TOO_OLD", part.text("health.reasons.0"));
        // 50 more cycles make a result old as well.
        UUID second = workshop.part(organisation, workshop.model());
        Map<String, Object> counted = new LinkedHashMap<>(capacityTest(bench, daysAgo(30), 34));
        var values = new java.util.ArrayList<>(values(34));
        values.add(value("CYCLE_COUNT", 100, "cycles"));
        counted.put("values", values);
        add(second, counted);
        assertEquals(0, as(owner).get("/parts/" + second).expect(200).at("health.reasons").size());
        add(
                second,
                Map.of(
                        "kind",
                        "FLIGHT_SUMMARY",
                        "place",
                        "IN_DRONE",
                        "observedAt",
                        daysAgo(3).toString(),
                        "sourceId",
                        bench,
                        "values",
                        List.of(value("CYCLE_COUNT", 151, "cycles"))));
        Answer used = as(owner).get("/parts/" + second).expect(200);
        assertEquals("TEST_TOO_OLD", used.text("health.reasons.0"));
        assertEquals("100", used.text("health.cycles"));
    }

    @Test
    void longListsComeInPages() {
        for (int i = 0; i < 5; i++) add(battery, capacityTest(bench, daysAgo(10 + i), 34));
        String path = "/parts/" + battery + "/evidence?limit=2";
        Answer first = as(owner).get(path).expect(200);
        Answer second = as(owner).get(path + "&cursor=" + first.text("next")).expect(200);
        Answer third = as(owner).get(path + "&cursor=" + second.text("next")).expect(200);
        assertEquals(1, third.at("items").size());
        assertTrue(third.at("next").isNull());
        assertTrue(
                first.text("items.1.observedAt").compareTo(second.text("items.0.observedAt")) > 0);
    }

    @Test
    void theProtocolInTheProgramIsTheProtocolInTheDocument() throws IOException {
        String document = Files.readString(Path.of("../docs/battery-test-protocol.md"));
        String body = document.substring(document.indexOf("```json") + 7);
        Answer list = as(owner).get("/test-protocols").expect(200);
        var protocol =
                list.at("items")
                        .valueStream()
                        .filter(p -> p.path("code").asString().equals("CAP-TEST"))
                        .findFirst()
                        .orElseThrow();
        assertEquals(JSON.readTree(body.substring(0, body.indexOf("```"))), protocol.path("body"));
        assertEquals("DRAFT", protocol.path("status").asString());
    }
}
