package aeris.views;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.shared.Days;
import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The numbers of a year say what the records say, and nothing about anybody else. */
class ReportApiTest extends ApiTest {
    private final int year = Days.of(Instant.now()).getYear();
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID battery;
    private UUID bench;

    @BeforeEach
    void anOrganisationWithABattery() {
        workshop = new Workshop(admin);
        owner = person("Owner who counts");
        organisation = organisation(owner, "Counted");
        battery = workshop.part(organisation, workshop.model());
        bench = as(owner).post("/sources", tester()).expect(201).id();
    }

    private Answer numbers(String query) {
        return as(owner).get("/reports/numbers" + query).expect(200);
    }

    private String test(double capacity) {
        return as(owner)
                .post(
                        "/parts/" + battery + "/evidence",
                        capacityTest(bench, Instant.now().minusSeconds(3600), capacity))
                .expect(201)
                .text("evidence.id");
    }

    private void correct(String test, String reason) {
        as(owner)
                .post(
                        "/evidence/" + test + "/corrections",
                        Map.of(
                                "reason",
                                reason,
                                "evidence",
                                capacityTest(bench, Instant.now().minusSeconds(3600), 38.4)))
                .expect(201);
    }

    /** A decision of some day, with what people said about it later. The last word counts. */
    private UUID decision(String route, Instant when, UUID replaces, String... outcomes) {
        UUID id = UUID.randomUUID();
        UUID person =
                admin.sql("SELECT person_id FROM membership WHERE organisation_id = ?")
                        .param(organisation)
                        .query(UUID.class)
                        .single();
        admin.sql(
                        "INSERT INTO decision (id, component_instance_id, route, reason, organisation_id, decided_by, decided_at, replaces_decision_id) VALUES (?, ?, ?, 'It is so', ?, ?, ?, ?)")
                .params(id, battery, route, organisation, person, Timestamp.from(when), replaces)
                .update();
        for (int i = 0; i < outcomes.length; i++)
            admin.sql(
                            "INSERT INTO decision_outcome (id, decision_id, outcome, recorded_by, recorded_at) VALUES (gen_random_uuid(), ?, ?, ?, ?)")
                    .params(id, outcomes[i], person, Timestamp.from(when.plusSeconds(60 + i)))
                    .update();
        return id;
    }

    private static Instant on(int year, int month, int day, int hour) {
        return LocalDate.of(year, month, day).atTime(hour, 0).atZone(Days.ZONE).toInstant();
    }

    @Test
    void howDecisionsTurnedOut() {
        UUID first = decision("REPAIR", on(2024, 1, 1, 0), null, "AS_EXPECTED");
        UUID second = decision("REPAIR", on(2024, 3, 1, 9), first, "AS_EXPECTED", "FAILED_IN_USE");
        UUID third = decision("REPAIR", on(2024, 12, 31, 23), second, "BETTER");
        assertEquals("[]", numbers("?year=2023").at("routes").toString());
        assertEquals(
                "[{\"route\":\"REPAIR\",\"asExpected\":0,\"better\":1,\"worse\":0,\"notCarriedOut\":0,\"open\":0}]",
                numbers("?year=2024").at("routes").toString(),
                "what was replaced does not count, and the year ends at midnight in Qatar");
        decision("RECYCLE", on(2025, 1, 1, 0), third);
        assertEquals("[]", numbers("?year=2024").at("routes").toString());
        assertEquals(1, numbers("?year=2025").at("routes.0.open").asInt());
        assertEquals(2024, numbers("").at("firstYear").asInt());
        assertEquals(year, numbers("").at("year").asInt());
        as(owner).get("/reports/numbers?year=24").refused(400, "BAD_REQUEST");
    }

    @Test
    void theLastWordCounts() {
        decision("KEEP", on(2024, 6, 1, 9), null, "AS_EXPECTED", "FAILED_IN_USE");
        assertEquals(1, numbers("?year=2024").at("routes.0.worse").asInt());
        assertEquals(0, numbers("?year=2024").at("routes.0.asExpected").asInt());
    }

    @Test
    void howManyTestsWereWrong() {
        assertEquals(0, numbers("").at("tests.added").asInt());
        assertTrue(numbers("").at("firstYear").isNull());
        test(38.0);
        correct(test(3.84), "The decimal point was wrong");
        correct(test(3.84), "the decimal point was wrong.");
        String other = test(12.0);
        as(owner)
                .post(
                        "/evidence/" + other + "/withdrawal",
                        Map.of("reason", "It was another battery"))
                .expect(201);
        Answer now = numbers("");
        assertEquals(
                "{\"added\":4,\"corrected\":2,\"takenBack\":1,\"files\":0}",
                now.at("tests").toString());
        assertEquals(
                List.of("The decimal point was wrong 2", "It was another battery 1"),
                now.at("reasons")
                        .valueStream()
                        .map(r -> r.path("reason").asString() + " " + r.path("tests").asInt())
                        .toList());
        assertEquals(year, now.at("firstYear").asInt());
    }

    @Test
    void everybodyCountsForThemselves() {
        correct(test(3.84), "The decimal point was wrong");
        Person stranger = person("Stranger who counts");
        organisation(stranger, "Elsewhere");
        Answer theirs = as(stranger).get("/reports/numbers").expect(200);
        assertEquals(0, theirs.at("tests.added").asInt());
        assertEquals(0, theirs.at("reasons").size());
        assertTrue(theirs.at("firstYear").isNull());
    }
}
