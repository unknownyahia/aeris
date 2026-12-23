package aeris.views;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** What a battery says about its own result: from the first test to a doubt that somebody clears up. */
class HowSureApiTest extends ApiTest {
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID battery;
    private UUID bench;

    @BeforeEach
    void aBatteryAndATester() {
        workshop = new Workshop(admin);
        owner = person("Owner who asks");
        organisation = organisation(owner, "How sure");
        battery = workshop.part(organisation, workshop.model());
        bench = as(owner).post("/sources", tester()).expect(201).id();
        as(owner)
                .post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .expect(200);
    }

    private static Instant daysAgo(int days) {
        return Instant.now().minus(days, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
    }

    private String test(int daysAgo, double capacity, String... files) {
        Map<String, Object> body = new HashMap<>(capacityTest(bench, daysAgo(daysAgo), capacity));
        body.put("fileIds", List.of(files));
        return as(owner)
                .post("/parts/" + battery + "/evidence", body)
                .expect(201)
                .text("evidence.id");
    }

    private JsonNode findings(Person who) {
        return as(who).get("/parts/" + battery).expect(200).at("findings");
    }

    private List<String> codes() {
        return findings(owner).valueStream().map(f -> f.path("code").asString()).toList();
    }

    private void remark(String words) {
        as(owner)
                .post(
                        "/parts/" + battery + "/evidence",
                        Map.of(
                                "kind",
                                "INSPECTION",
                                "place",
                                "ON_SHELF",
                                "observedAt",
                                Instant.now().minusSeconds(2).toString(),
                                "note",
                                words,
                                "values",
                                List.of()))
                .expect(201);
    }

    @Test
    void aBatteryWithoutANumberHasNothingToBeSureAbout() {
        assertEquals(List.of(), codes());
        as(owner)
                .post(
                        "/sources",
                        Map.of(
                                "kind",
                                "BENCH_TESTER",
                                "name",
                                "Old bench",
                                "calibratedUntil",
                                LocalDate.now().minusYears(1).toString()))
                .expect(201);
        remark("Looks new");
        assertEquals(List.of(), codes(), "a remark alone says nothing about a number");
    }

    @Test
    void aSecondTestSpeaksAndACorrectionClearsItUp() {
        test(60, 37.5);
        String first = test(4, 36.9);
        assertEquals(
                List.of(
                        "CONDITIONS_MET",
                        "FITS_TEST_BEFORE",
                        "NOT_REPEATED",
                        "NO_FILE",
                        "NO_CYCLES"),
                codes());
        byte[] report = ("%PDF-1.7 " + UUID.randomUUID()).getBytes(StandardCharsets.UTF_8);
        test(2, 34.0, as(owner).upload("Report.pdf", report).expect(201).text("id"));
        JsonNode doubt = findings(owner).get(0);
        assertEquals("SECOND_TEST_DIFFERS", doubt.path("code").asString());
        assertEquals("AGAINST", doubt.path("says").asString());
        assertEquals(first, doubt.path("evidenceId").asString());
        assertEquals(2, doubt.path("days").asInt());
        assertEquals("36.9", doubt.path("capacityAh").asString());
        assertTrue(codes().contains("FILE_ATTACHED"));
        assertFalse(codes().contains("NO_FILE"));

        // Somebody finds the slip: 36.9 should have been 33.9.
        as(owner)
                .post(
                        "/evidence/" + first + "/corrections",
                        Map.of(
                                "reason",
                                "Two digits were mixed up",
                                "evidence",
                                capacityTest(bench, daysAgo(4), 33.9)))
                .expect(201);
        assertEquals("SECOND_TEST_AGREES", codes().getFirst());
        assertFalse(codes().contains("SECOND_TEST_DIFFERS"));
    }

    @Test
    void aRemarkSinceTheTestStandsNextToTheResult() {
        test(3, 34.0);
        remark("A dent at the lower corner");
        JsonNode first = findings(owner).get(0);
        assertEquals("REMARK", first.path("code").asString());
        assertEquals("A dent at the lower corner", first.path("text").asString());
        assertEquals(
                "SAID",
                first.path("says").asString(),
                "\"No damage\" speaks for it, a dent against it");
    }

    @Test
    void whatTheResultOfAnOldTestSaysToday() {
        test(200, 34.0);
        JsonNode old = findings(owner).get(0);
        assertEquals("TEST_TOO_OLD", old.path("code").asString());
        assertEquals(200, old.path("days").asInt());
    }

    @Test
    void aGuestReadsTheSame() {
        test(3, 34.0);
        test(1, 34.2);
        Person guest = person("Guest who reads");
        workshop.share(battery, organisation, organisation(guest, "Repair shop"), false);
        assertEquals(findings(owner), findings(guest));
    }
}
