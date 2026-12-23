package aeris.evidence;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** A battery tester with an account of its own: it sends its results itself, and can do nothing else. */
class DeviceApiTest extends ApiTest {
    private static final Instant NOW = Instant.now().truncatedTo(ChronoUnit.SECONDS);
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID battery;
    private UUID bench;

    @BeforeEach
    void aTesterWithAnAccount() {
        workshop = new Workshop(admin);
        owner = person("Owner of the tester");
        organisation = organisation(owner, "Workshop");
        battery = workshop.part(organisation, workshop.model());
        bench = tester(owner);
        account(bench);
    }

    private UUID tester(Person person) {
        return as(person).post("/sources", Workshop.tester()).expect(201).id();
    }

    /** What "aeris device" writes into the database. */
    private void account(UUID source) {
        admin.sql("UPDATE evidence_source SET client_id = 'device-' || id WHERE id = ?")
                .param(source)
                .update();
    }

    private static Instant daysAgo(int days) {
        return NOW.minus(days, ChronoUnit.DAYS);
    }

    private static Map<String, Object> numbered(Map<String, Object> test, String number) {
        Map<String, Object> more = new LinkedHashMap<>(test);
        more.put("externalKey", number);
        return more;
    }

    private String evidence() {
        return "/parts/" + battery + "/evidence";
    }

    private int tests() {
        return as(owner).get(evidence()).expect(200).at("items").size();
    }

    @Test
    void itsResultCountsLikeOneThatAPersonTyped() {
        as(owner)
                .post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .expect(200);
        Answer sent =
                asDevice(bench).post(evidence(), capacityTest(bench, daysAgo(1), 34.0)).expect(201);
        assertEquals("MEASURED", sent.text("evidence.basis"));
        assertEquals(bench.toString(), sent.text("evidence.source.id"));
        assertTrue(sent.at("evidence.person").isNull(), "nobody typed it");
        assertTrue(sent.at("health").isNull(), "a device sends, and learns nothing");
        assertEquals(
                "82.9",
                as(owner).get("/parts/" + battery).expect(200).text("health.retentionPercent"));
        assertTrue(
                as(owner)
                        .get("/sources")
                        .expect(200)
                        .at("items")
                        .valueStream()
                        .filter(s -> s.path("id").asString().equals(bench.toString()))
                        .allMatch(s -> s.path("sendsItself").asBoolean()));
        Answer history = as(owner).get("/parts/" + battery + "/history").expect(200);
        assertEquals("Capacity test: 34.0 ± 0.4 Ah, 83% left", history.text("items.0.text"));
        assertTrue(history.at("items.0.person").isNull());
        assertEquals("Workshop", history.text("items.0.organisation.name"));
    }

    @Test
    void itCanDoNothingElse() {
        Caller device = asDevice(bench);
        for (String address :
                List.of(
                        "/me",
                        "/parts",
                        "/parts/" + battery,
                        evidence(),
                        "/parts/" + battery + "/history",
                        "/sources",
                        "/members")) device.get(address).refused(403, "PERMISSION_MISSING");
        device.post("/sources", Workshop.tester()).refused(403, "PERMISSION_MISSING");
        device.post("/parts", Map.of("typeId", UUID.randomUUID()))
                .refused(403, "PERMISSION_MISSING");
        device.patch("/sources/" + bench, Map.of("active", false))
                .refused(403, "PERMISSION_MISSING");
        device.in(organisation).get("/me").refused(403, "PERMISSION_MISSING");
        device.in(UUID.randomUUID())
                .post(evidence(), capacityTest(bench, daysAgo(1), 34))
                .refused(404, "NOT_FOUND");
        assertEquals(0, tests());
        assertEquals(
                0,
                admin.sql("SELECT count(*) FROM person WHERE subject = ?")
                        .param(UUID.nameUUIDFromBytes(("device-" + bench).getBytes()).toString())
                        .query(Integer.class)
                        .single(),
                "a device is no person");
    }

    @Test
    void itSpeaksOnlyForItself() {
        UUID other = tester(owner);
        account(other);
        asDevice(bench)
                .post(evidence(), capacityTest(other, daysAgo(1), 34))
                .refused(422, "SOURCE_MISMATCH");
        // A person can still read it off and type.
        as(owner).post(evidence(), capacityTest(bench, daysAgo(1), 34)).expect(201);
    }

    @Test
    void aDeviceOfAnotherOrganisationFindsNothing() {
        Person stranger = person("Stranger");
        organisation(stranger, "Elsewhere");
        UUID theirs = tester(stranger);
        account(theirs);
        asDevice(theirs)
                .post(evidence(), capacityTest(theirs, daysAgo(1), 34))
                .refused(404, "NOT_FOUND");
        String code =
                admin.sql("SELECT public_code FROM component_instance WHERE id = ?")
                        .param(battery)
                        .query(String.class)
                        .single();
        asDevice(theirs)
                .post("/parts/" + code + "/evidence", capacityTest(theirs, daysAgo(1), 34))
                .refused(404, "NOT_FOUND");
        assertEquals(0, tests());
    }

    @Test
    void whoIsSwitchedOffIsNobodyAtOnce() {
        var test = capacityTest(bench, daysAgo(1), 34);
        as(owner).patch("/sources/" + bench, Map.of("active", false)).expect(200);
        asDevice(bench).post(evidence(), test).refused(401, "SIGN_IN_REQUIRED");
        as(owner).patch("/sources/" + bench, Map.of("active", true)).expect(200);
        asDevice(bench).post(evidence(), test).expect(201);
        admin.sql("UPDATE evidence_source SET client_id = NULL WHERE id = ?").param(bench).update();
        asDevice(bench).post(evidence(), test).refused(401, "SIGN_IN_REQUIRED");
        asDevice(UUID.randomUUID()).post(evidence(), test).refused(401, "SIGN_IN_REQUIRED");
    }

    @Test
    void afterALostAnswerItSendsTheSameAgain() {
        var device = asDevice(bench).with("Idempotency-Key", "one-key-for-one-test");
        var test = numbered(capacityTest(bench, daysAgo(1), 34.0), "run 7");
        Answer first = device.post(evidence(), test).expect(201);
        Answer second = device.post(evidence(), test).expect(201);
        assertEquals(first.body(), second.body());
        device.post(evidence(), capacityTest(bench, daysAgo(1), 35.0))
                .refused(409, "IDEMPOTENCY_CONFLICT");
        // The same run of the tester under a new key, for example after its program was installed
        // again.
        Answer known =
                asDevice(bench)
                        .post(evidence(), numbered(capacityTest(bench, daysAgo(1), 34.0), "run 7"))
                        .refused(409, "ALREADY_EXISTS");
        assertEquals("externalKey", known.text("problems.0.field"));
        assertEquals(1, tests());
        // Two devices may count alike and invent the same key.
        UUID other = tester(owner);
        account(other);
        asDevice(other)
                .with("Idempotency-Key", "one-key-for-one-test")
                .post(evidence(), numbered(capacityTest(other, daysAgo(2), 34.0), "run 7"))
                .expect(201);
        assertEquals(2, tests());
        asDevice(bench)
                .with("Idempotency-Key", "short")
                .post(evidence(), test)
                .refused(400, "BAD_REQUEST");
    }

    @Test
    void itKnowsABatteryByWhatStandsOnIt() {
        String mark = UUID.randomUUID().toString().substring(0, 8);
        UUID type = workshop.model();
        UUID one = workshop.part(organisation, type, "Pack-" + mark, daysAgo(400));
        UUID two = workshop.part(organisation, type);
        number(one, "HT-" + mark + "-1", "ACTIVE");
        number(two, "HT-" + mark + "-2", "ACTIVE");
        for (String name :
                List.of("Pack-" + mark, "pack" + mark, "ht" + mark + "1", "HT%20" + mark + "%201"))
            assertEquals(
                    one.toString(),
                    asDevice(bench)
                            .post(
                                    "/parts/" + name + "/evidence",
                                    capacityTest(bench, daysAgo(1), 34))
                            .expect(201)
                            .text("evidence.partId"),
                    name);
        // The number of one battery is the own code of another: the code wins.
        UUID three = workshop.part(organisation, type, "HT-" + mark + "-2", daysAgo(400));
        assertEquals(
                three.toString(),
                asDevice(bench)
                        .post(
                                "/parts/HT-" + mark + "-2/evidence",
                                capacityTest(bench, daysAgo(1), 34))
                        .expect(201)
                        .text("evidence.partId"));
        for (String unknown : List.of("HT-" + mark + "-9", "-", "%20"))
            asDevice(bench)
                    .post("/parts/" + unknown + "/evidence", capacityTest(bench, daysAgo(1), 34))
                    .refused(404, "NOT_FOUND");
        // One number on two batteries: AERIS never guesses.
        UUID four = workshop.part(organisation, type);
        number(four, "HT-" + mark + "-1", "DISPUTED");
        asDevice(bench)
                .post("/parts/HT-" + mark + "-1/evidence", capacityTest(bench, daysAgo(1), 34))
                .refused(409, "NUMBER_ALREADY_USED");
    }

    private void number(UUID part, String value, String status) {
        admin.sql(
                        """
                        INSERT INTO part_identifier (id, component_instance_id, component_type_id, scheme, value, status, note, recorded_at)
                        SELECT gen_random_uuid(), id, component_type_id, 'OTHER', ?, ?, 'On both cases', now() FROM component_instance WHERE id = ?
                        """)
                .params(value, status, part)
                .update();
    }

    @Test
    void nobodySpeaksForTheSimulator() {
        UUID simulator = UUID.randomUUID();
        admin.sql(
                        "INSERT INTO evidence_source (id, organisation_id, kind, name) VALUES (?, ?, 'SIMULATOR', 'Simulated flights')")
                .params(simulator, organisation)
                .update();
        Answer refused =
                as(owner)
                        .post(evidence(), capacityTest(simulator, daysAgo(1), 34))
                        .refused(422, "SOURCE_MISMATCH");
        assertEquals(
                "\"Simulated flights\" sends its values itself. Choose a device that you read off.",
                refused.text("detail"));
    }

    @Test
    void aListCanLeaveOutWhatItDoesNotNeed() {
        UUID eyes =
                as(owner)
                        .post("/sources", Map.of("kind", "PERSON", "name", "By eye"))
                        .expect(201)
                        .id();
        as(owner).post(evidence(), capacityTest(bench, daysAgo(2), 34)).expect(201);
        for (String kind : List.of("INSPECTION", "FLIGHT_SUMMARY"))
            as(owner)
                    .post(
                            evidence(),
                            Map.of(
                                    "kind",
                                    kind,
                                    "place",
                                    "ON_SHELF",
                                    "observedAt",
                                    daysAgo(1).toString(),
                                    "sourceId",
                                    eyes,
                                    "note",
                                    "Fine",
                                    "values",
                                    List.of()))
                    .expect(201);
        assertEquals(3, tests());
        Answer two = as(owner).get(evidence() + "?kind=CAPACITY_TEST,INSPECTION").expect(200);
        assertEquals(
                List.of("INSPECTION", "CAPACITY_TEST"),
                two.at("items").valueStream().map(i -> i.path("kind").asString()).toList());
        as(owner).get(evidence() + "?kind=DREAM").refused(400, "BAD_REQUEST");
        Answer part = as(owner).get("/parts/" + battery).expect(200);
        assertEquals(1, part.at("flights.count").intValue());
        assertTrue(part.at("flights.minutes").isNull(), "nobody said how long");
        assertFalse(part.at("flights.simulated").asBoolean());
    }
}
