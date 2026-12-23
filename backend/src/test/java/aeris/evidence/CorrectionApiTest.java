package aeris.evidence;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.shared.TestDatabase;
import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.JsonNode;

/** Mistakes are put right in the open: the wrong test stays, with the reason, and no longer counts. */
class CorrectionApiTest extends ApiTest {
    private static final Instant NOW = Instant.now().truncatedTo(ChronoUnit.SECONDS);
    @Autowired private JdbcTemplate old;
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID battery;
    private UUID bench;

    @BeforeEach
    void aBatteryAndATester() {
        workshop = new Workshop(admin);
        owner = person("Olivia Owner");
        organisation = organisation(owner, "Slips");
        battery = workshop.part(organisation, workshop.model());
        bench = as(owner).post("/sources", tester()).expect(201).id();
        as(owner)
                .post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .expect(200);
    }

    private static Instant daysAgo(int days) {
        return NOW.minus(days, ChronoUnit.DAYS);
    }

    private String test(Person who, UUID part, int daysAgo, double ah) {
        return as(who).post(
                        "/parts/" + part + "/evidence", capacityTest(bench, daysAgo(daysAgo), ah))
                .expect(201)
                .text("evidence.id");
    }

    private Map<String, Object> right(int daysAgo, double ah, String reason) {
        return Map.of("reason", reason, "evidence", capacityTest(bench, daysAgo(daysAgo), ah));
    }

    private Answer part() {
        return as(owner).get("/parts/" + battery).expect(200);
    }

    private JsonNode seen(String test) {
        return as(owner)
                .get("/parts/" + battery + "/evidence")
                .expect(200)
                .at("items")
                .valueStream()
                .filter(t -> t.path("id").asString().equals(test))
                .findFirst()
                .orElseThrow();
    }

    private List<String> history(UUID part) {
        return as(owner)
                .get("/parts/" + part + "/history")
                .expect(200)
                .at("items")
                .valueStream()
                .map(e -> e.path("text").asString())
                .toList();
    }

    @Test
    void theRightValueCountsAndTheWrongOneStays() {
        String wrong = test(owner, battery, 3, 3.69);
        assertEquals("9.0", part().text("health.retentionPercent"));
        String result = part().text("health.assessmentId");
        Answer put =
                as(owner)
                        .post(
                                "/evidence/" + wrong + "/corrections",
                                right(3, 36.9, " The decimal point was wrong "))
                        .expect(201);
        String right = put.text("evidence.id");
        assertEquals(wrong, put.text("evidence.corrects"));
        assertEquals("The decimal point was wrong", put.text("evidence.correctionReason"));
        assertEquals("90.0", put.text("health.retentionPercent"));
        assertEquals("90.0", part().text("health.retentionPercent"));
        assertEquals(right, seen(wrong).path("correctedBy").asString());
        assertEquals(0, put.at("evidence.warnings").size(), "it is not better than itself");

        Answer before = as(owner).get("/assessments/" + result).expect(200);
        assertEquals("9.0", before.text("health.retentionPercent"), "the old result still opens");
        assertEquals(put.text("health.assessmentId"), before.text("replacedBy"));
        assertEquals(
                List.of(
                        "Correction of the test of "
                                + day(3)
                                + ": 36.9 ± 0.4 Ah, 90% left. The decimal point was wrong",
                        "Capacity test: 3.69 ± 0.4 Ah, 9% left. Corrected later"),
                history(battery).subList(0, 2));
        assertTrue(
                as(owner)
                        .get("/parts/" + battery + "/integrity")
                        .expect(200)
                        .at("intact")
                        .asBoolean());
    }

    private static String day(int daysAgo) {
        return java.time.format.DateTimeFormatter.ofPattern("d MMMM uuuu", java.util.Locale.ENGLISH)
                .format(aeris.shared.Days.of(daysAgo(daysAgo)));
    }

    @Test
    void aCorrectionCanBeCorrectedAndTheFirstOneOnlyOnce() {
        String first = test(owner, battery, 3, 3.69);
        String second =
                as(owner)
                        .post(
                                "/evidence/" + first + "/corrections",
                                right(3, 39.6, "Decimal point"))
                        .expect(201)
                        .text("evidence.id");
        String third =
                as(owner)
                        .post(
                                "/evidence/" + second + "/corrections",
                                right(4, 36.9, "Two digits were the wrong way round"))
                        .expect(201)
                        .text("evidence.id");
        assertEquals("90.0", part().text("health.retentionPercent"));
        assertEquals(second, seen(third).path("corrects").asString());
        assertEquals(first, seen(second).path("corrects").asString());
        for (String over : List.of(first, second)) {
            as(owner)
                    .post("/evidence/" + over + "/corrections", right(3, 30, "Once more"))
                    .refused(409, "ALREADY_CORRECTED");
            as(owner)
                    .post("/evidence/" + over + "/withdrawal", Map.of("reason", "Not this one"))
                    .refused(409, "ALREADY_CORRECTED");
        }
    }

    @Test
    void ofTwoPeopleAtTheSameMomentOneIsFirst() throws Exception {
        Person layla = member(as(owner), "Layla", "ASSESSOR");
        String wrong = test(owner, battery, 3, 3.69);
        Callable<Integer> one = () -> correct(owner, wrong, 36.9);
        Callable<Integer> two = () -> correct(layla, wrong, 36.8);
        try (var pool = Executors.newFixedThreadPool(2)) {
            List<Integer> answers =
                    pool.invokeAll(List.of(one, two)).stream()
                            .map(CorrectionApiTest::get)
                            .sorted()
                            .toList();
            assertEquals(List.of(201, 409), answers);
        }
    }

    private static int get(java.util.concurrent.Future<Integer> answer) {
        try {
            return answer.get();
        } catch (Exception problem) {
            throw new IllegalStateException(problem);
        }
    }

    private int correct(Person who, String wrong, double ah) {
        return as(who).post("/evidence/" + wrong + "/corrections", right(3, ah, "Decimal point"))
                .answer()
                .status();
    }

    @Test
    void peoplePutTheirOwnSlipsRightForOneDay() {
        Person sami = member(as(owner), "Sami", "TECHNICIAN");
        Person tariq = member(as(owner), "Tariq", "TECHNICIAN");
        Person omar = member(as(owner), "Omar", "AUDITOR");
        String his = test(sami, battery, 3, 3.69);
        var right = right(3, 36.9, "Decimal point");
        as(tariq)
                .post("/evidence/" + his + "/corrections", right)
                .refused(403, "PERMISSION_MISSING");
        as(omar).post("/evidence/" + his + "/corrections", right)
                .refused(403, "PERMISSION_MISSING");
        as(tariq)
                .post("/evidence/" + his + "/withdrawal", Map.of("reason", "Not mine"))
                .refused(403, "PERMISSION_MISSING");
        String second =
                as(sami).post("/evidence/" + his + "/corrections", right)
                        .expect(201)
                        .text("evidence.id");
        TestDatabase.withoutHistoryRules(
                old,
                "UPDATE evidence SET recorded_at = recorded_at - interval '25 hours', observed_at = observed_at - interval '2 days' WHERE id = ?",
                UUID.fromString(second));
        as(sami).post("/evidence/" + second + "/corrections", right(5, 36.8, "Read it again"))
                .refused(403, "PERMISSION_MISSING");
        Person layla = member(as(owner), "Layla", "ASSESSOR");
        as(layla)
                .post("/evidence/" + second + "/corrections", right(5, 36.8, "Read it again"))
                .expect(201);
    }

    @Test
    void whatIsStillWrongIsNamedWithItsPlaceInTheForm() {
        String wrong = test(owner, battery, 3, 36.9);
        Answer refused =
                as(owner)
                        .post("/evidence/" + wrong + "/corrections", right(-1, 34000, "Better"))
                        .refused(422, "FUTURE_OBSERVATION");
        assertEquals("evidence.observedAt", refused.text("problems.0.field"));
        assertEquals("evidence.values.DISCHARGE_CAPACITY", refused.text("problems.1.field"));
        as(owner)
                .post(
                        "/evidence/" + wrong + "/corrections",
                        Map.of(
                                "reason",
                                "Something else",
                                "evidence",
                                Map.of(
                                        "kind",
                                        "INSPECTION",
                                        "place",
                                        "ON_SHELF",
                                        "observedAt",
                                        daysAgo(1).toString(),
                                        "note",
                                        "Fine",
                                        "values",
                                        List.of())))
                .refused(422, "CORRECTION_NOT_ALLOWED");
        as(owner)
                .post(
                        "/evidence/" + wrong + "/corrections",
                        Map.of("reason", "  ", "evidence", capacityTest(bench, daysAgo(3), 36)))
                .refused(400, "BAD_REQUEST");
        assertTrue(seen(wrong).path("correctedBy").isNull());
    }

    @Test
    void aTesterThatIsGoneTodayCanStayInTheCorrection() {
        String wrong = test(owner, battery, 3, 3.69);
        as(owner).patch("/sources/" + bench, Map.of("active", false)).expect(200);
        as(owner)
                .post("/parts/" + battery + "/evidence", capacityTest(bench, daysAgo(2), 36))
                .refused(422, "SOURCE_SWITCHED_OFF");
        as(owner)
                .post("/evidence/" + wrong + "/corrections", right(3, 36.9, "Decimal point"))
                .expect(201);
    }

    @Test
    void whatAnotherOrganisationWroteStaysAndGetsARemark() {
        Person hana = person("Hana");
        UUID shop = organisation(hana, "Al Wakra Drone Repair");
        UUID theirs = as(hana).post("/sources", tester()).expect(201).id();
        workshop.share(battery, organisation, shop, true);
        String test =
                as(hana).post(
                                "/parts/" + battery + "/evidence",
                                capacityTest(theirs, daysAgo(2), 3.69))
                        .expect(201)
                        .text("evidence.id");
        as(owner)
                .post("/evidence/" + test + "/corrections", right(2, 36.9, "Decimal point"))
                .refused(422, "CORRECTION_NOT_ALLOWED");
        as(owner)
                .post("/evidence/" + test + "/withdrawal", Map.of("reason", "Cannot be"))
                .refused(422, "CORRECTION_NOT_ALLOWED");
        // Nobody has to set up a device for what people see.
        for (int i = 0; i < 2; i++)
            as(owner)
                    .post(
                            "/parts/" + battery + "/evidence",
                            Map.of(
                                    "kind",
                                    "INSPECTION",
                                    "place",
                                    "ON_SHELF",
                                    "observedAt",
                                    daysAgo(1).toString(),
                                    "note",
                                    "The test of the shop is ten times too low",
                                    "values",
                                    List.of()))
                    .expect(201);
        Answer sources = as(owner).get("/sources").expect(200);
        assertEquals(
                1,
                sources.at("items")
                        .valueStream()
                        .filter(s -> s.path("kind").asString().equals("PERSON"))
                        .count());
        assertTrue(
                history(battery).contains("Inspection. The test of the shop is ten times too low"));
        as(owner)
                .post(
                        "/parts/" + battery + "/evidence",
                        Map.of(
                                "kind",
                                "FLIGHT_SUMMARY",
                                "place",
                                "IN_DRONE",
                                "observedAt",
                                daysAgo(1).toString(),
                                "note",
                                "A flight",
                                "values",
                                List.of()))
                .refused(422, "SOURCE_REQUIRED");
        // A stranger sees nothing of all this.
        Person stranger = person("Stranger");
        organisation(stranger, "Elsewhere");
        as(stranger)
                .post("/evidence/" + test + "/corrections", right(2, 36.9, "Decimal point"))
                .refused(404, "NOT_FOUND");
        as(stranger)
                .post("/evidence/" + test + "/withdrawal", Map.of("reason", "Curious"))
                .refused(404, "NOT_FOUND");
    }

    @Test
    void aTestAtTheWrongBatteryMovesToTheRightOne() {
        String code = "Right-" + UUID.randomUUID().toString().substring(0, 8);
        UUID other = workshop.part(organisation, workshop.model(), code, daysAgo(300));
        test(owner, battery, 30, 38);
        String wrong = test(owner, battery, 3, 30);
        String result = part().text("health.assessmentId");
        assertEquals("73.2", part().text("health.retentionPercent"));
        Answer done =
                as(owner)
                        .post(
                                "/evidence/" + wrong + "/withdrawal",
                                Map.of("reason", "Two batteries on the table", "belongsTo", code))
                        .expect(201);
        assertEquals("92.7", done.text("health.retentionPercent"), "the test before counts again");
        assertEquals("92.7", part().text("health.retentionPercent"));
        assertEquals("Two batteries on the table", seen(wrong).at("/withdrawn/reason").asString());
        assertEquals(code, seen(wrong).at("/withdrawn/movedTo/code").asString());
        assertEquals("Olivia Owner", seen(wrong).at("/withdrawn/person/name").asString());
        assertEquals(other.toString(), done.text("moved.partId"));
        assertTrue(done.at("moved.corrects").isNull());
        assertEquals("First entered at " + part().text("code"), done.text("moved.note"));
        Answer right = as(owner).get("/parts/" + other).expect(200);
        assertEquals("73.2", right.text("health.retentionPercent"));
        assertTrue(as(owner).get("/assessments/" + result).expect(200).at("withdrawn").asBoolean());
        assertEquals(
                List.of(
                        "Test of "
                                + day(3)
                                + " taken back. It belongs to "
                                + code
                                + ". Two batteries on the table",
                        "Capacity test: 30.0 ± 0.4 Ah, 73% left. Taken back later"),
                history(battery).subList(0, 2));
        for (UUID each : List.of(battery, other))
            assertTrue(
                    as(owner)
                            .get("/parts/" + each + "/integrity")
                            .expect(200)
                            .at("intact")
                            .asBoolean());
        as(owner)
                .post("/evidence/" + wrong + "/withdrawal", Map.of("reason", "Once more"))
                .refused(409, "ALREADY_CORRECTED");
        as(owner)
                .post("/evidence/" + wrong + "/corrections", right(3, 31, "Once more"))
                .refused(409, "ALREADY_CORRECTED");
    }

    @Test
    void aTestMovesOnlyToABatteryThatItFits() {
        String wrong = test(owner, battery, 30, 30);
        UUID young = workshop.part(organisation, workshop.model("16"));
        String own = part().text("code");
        for (var refused :
                Map.of(own, "CORRECTION_NOT_ALLOWED", "BAT-NOWHERE", "NOT_FOUND").entrySet()) {
            Answer answer =
                    as(owner)
                            .post(
                                    "/evidence/" + wrong + "/withdrawal",
                                    Map.of(
                                            "reason",
                                            "Another battery",
                                            "belongsTo",
                                            refused.getKey()))
                            .refused(
                                    refused.getValue().equals("NOT_FOUND") ? 404 : 422,
                                    refused.getValue());
            assertEquals("belongsTo", answer.text("field"));
        }
        Answer small =
                as(owner)
                        .post(
                                "/evidence/" + wrong + "/withdrawal",
                                Map.of("reason", "Another battery", "belongsTo", young.toString()))
                        .refused(422, "OUT_OF_RANGE");
        assertEquals(
                "The test does not fit to that battery. A new battery of this model holds 16 Ah. Check the number and the unit.",
                small.text("detail"));
        assertTrue(seen(wrong).path("withdrawn").isNull(), "nothing happened");
        // Nobody knows where it belongs: then it is only taken back.
        as(owner)
                .post("/evidence/" + wrong + "/withdrawal", Map.of("reason", "The test broke off"))
                .expect(201);
        assertTrue(part().at("health").isNull());
        assertTrue(part().at("nextTestDue").isNull());
    }

    @Test
    void cyclesOfNewElectronicsMoveAsTheyStoodOnTheDisplay() {
        admin.sql(
                        "INSERT INTO electronics_change (id, component_instance_id, changed_at, cycles_before, cycles_are_exact, organisation_id, recorded_at) VALUES (gen_random_uuid(), ?, ?, 200, true, ?, now())")
                .params(battery, java.sql.Timestamp.from(daysAgo(40)), organisation)
                .update();
        UUID other = workshop.part(organisation, workshop.model());
        Map<String, Object> counted = new HashMap<>(capacityTest(bench, daysAgo(3), 34));
        var values = new java.util.ArrayList<>(values(34));
        values.add(value("CYCLE_COUNT", 12, "cycles"));
        counted.put("values", values);
        String wrong =
                as(owner)
                        .post("/parts/" + battery + "/evidence", counted)
                        .expect(201)
                        .text("evidence.id");
        assertEquals("212", part().text("health.cycles"));
        as(owner)
                .post(
                        "/evidence/" + wrong + "/withdrawal",
                        Map.of("reason", "Another battery", "belongsTo", other.toString()))
                .expect(201);
        assertEquals("12", as(owner).get("/parts/" + other).expect(200).text("health.cycles"));
    }

    @Test
    void whoDecidedWithTheWrongValueHearsAboutIt() {
        Person hana = person("Hana");
        UUID shop = organisation(hana, "Al Wakra Drone Repair");
        UUID theirs = as(hana).post("/sources", tester()).expect(201).id();
        workshop.share(battery, organisation, shop, true);
        String test =
                as(hana).post(
                                "/parts/" + battery + "/evidence",
                                capacityTest(theirs, daysAgo(2), 20))
                        .expect(201)
                        .text("evidence.id");
        UUID layla =
                UUID.fromString(
                        as(member(as(owner), "Layla", "ASSESSOR"))
                                .get("/me")
                                .expect(200)
                                .text("id"));
        admin.sql(
                        """
                        INSERT INTO decision (id, component_instance_id, route, reason, assessment_id, organisation_id, decided_by)
                        SELECT gen_random_uuid(), ?, 'RECYCLE', 'Only half is left', x.assessment_id, ?, ? FROM part_assessment_evidence x WHERE x.evidence_id = ?
                        """)
                .params(battery, organisation, layla, UUID.fromString(test))
                .update();
        assertEquals(List.of(), work());
        as(hana).post(
                        "/evidence/" + test + "/corrections",
                        Map.of(
                                "reason",
                                "It was 34",
                                "evidence",
                                capacityTest(theirs, daysAgo(2), 34)))
                .expect(201);
        assertEquals(List.of("DECISION_NEEDED " + layla), work());
        assertEquals(
                0,
                admin.sql("SELECT count(*) FROM work_item WHERE organisation_id = ?")
                        .param(shop)
                        .query(Integer.class)
                        .single());
    }

    private List<String> work() {
        return admin.sql(
                        "SELECT kind || ' ' || assigned_to FROM work_item WHERE organisation_id = ? AND component_instance_id = ? AND status = 'OPEN'")
                .params(organisation, battery)
                .query(String.class)
                .list();
    }

    @Test
    void aSimulatedFlightNeverBecomesARealOne() {
        UUID simulator = UUID.randomUUID();
        UUID flight = UUID.randomUUID();
        admin.sql(
                        "INSERT INTO evidence_source (id, organisation_id, kind, name) VALUES (?, ?, 'SIMULATOR', 'Simulated flights')")
                .params(simulator, organisation)
                .update();
        admin.sql(
                        """
                        INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, idempotency_key, request_sha256)
                        VALUES (?, ?, 'FLIGHT_SUMMARY', 'SIMULATED', 'IN_DRONE', now() - interval '1 hour', ?, ?, 'flight', repeat('0', 64))
                        """)
                .params(flight, battery, organisation, simulator)
                .update();
        UUID eyes =
                as(owner)
                        .post("/sources", Map.of("kind", "PERSON", "name", "By hand"))
                        .expect(201)
                        .id();
        as(owner)
                .post(
                        "/evidence/" + flight + "/corrections",
                        Map.of(
                                "reason",
                                "It was real",
                                "evidence",
                                Map.of(
                                        "kind",
                                        "FLIGHT_SUMMARY",
                                        "place",
                                        "IN_DRONE",
                                        "observedAt",
                                        daysAgo(1).toString(),
                                        "sourceId",
                                        eyes,
                                        "note",
                                        "Real",
                                        "values",
                                        List.of())))
                .refused(422, "CORRECTION_NOT_ALLOWED");
        as(owner)
                .post("/evidence/" + flight + "/withdrawal", Map.of("reason", "Only a try"))
                .expect(201);
        assertTrue(part().at("flights").isNull());
    }

    @Test
    void theSameRequestTwiceChangesNothingMore() {
        String wrong = test(owner, battery, 3, 3.69);
        var caller = as(owner).with("Idempotency-Key", "one-key-for-one-correction");
        var body = right(3, 36.9, "Decimal point");
        Answer first = caller.post("/evidence/" + wrong + "/corrections", body).expect(201);
        assertEquals(
                first.body(),
                caller.post("/evidence/" + wrong + "/corrections", body).expect(201).body());
        var back = as(owner).with("Idempotency-Key", "one-key-for-taking-back");
        String right = first.text("evidence.id");
        var why = Map.of("reason", "The test broke off");
        assertEquals(
                back.post("/evidence/" + right + "/withdrawal", why).expect(201).body(),
                back.post("/evidence/" + right + "/withdrawal", why).expect(201).body());
    }
}
