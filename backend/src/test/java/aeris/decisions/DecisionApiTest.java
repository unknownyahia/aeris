package aeris.decisions;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.JsonNode;

/** What was decided, why, why not something else, and whether it was right. */
class DecisionApiTest extends ApiTest {
    @LocalServerPort private int port;
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID model;
    private UUID battery;
    private UUID bench;

    @BeforeEach
    void aWeakBattery() {
        workshop = new Workshop(admin);
        owner = person("Owner who decides");
        organisation = organisation(owner, "Deciders");
        model = workshop.model();
        battery = workshop.part(organisation, model);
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

    /** @return the result of the new test */
    private String test(UUID part, int daysAgo, double capacity) {
        return as(owner)
                .post(
                        "/parts/" + part + "/evidence",
                        capacityTest(bench, daysAgo(daysAgo), capacity))
                .expect(201)
                .text("health.assessmentId");
    }

    private static Map<String, Object> decision(
            String route, String reason, String assessment, Map<String, String> others) {
        Map<String, Object> body = new HashMap<>();
        body.put("route", route);
        body.put("reason", reason);
        body.put("assessmentId", assessment);
        body.put(
                "others",
                others.entrySet().stream()
                        .map(o -> Map.of("route", o.getKey(), "whyNot", o.getValue()))
                        .toList());
        return body;
    }

    private Answer decide(UUID part, String route, String assessment) {
        return as(owner)
                .post(
                        "/parts/" + part + "/decisions",
                        decision(route, "Because it is so", assessment, Map.of()))
                .expect(201);
    }

    private String history(Person who, UUID part) {
        return as(who).get("/parts/" + part + "/history").expect(200).body().toString();
    }

    @Test
    void aDecisionKeepsWhatWasKnownAndWhatElseWasPossible() {
        test(battery, 20, 27.0);
        String result = test(battery, 4, 22.8);
        Answer decided =
                as(owner)
                        .post(
                                "/parts/" + battery + "/decisions",
                                decision(
                                        "REUSE",
                                        "  Good enough for the solar store ",
                                        result,
                                        Map.of(
                                                "REPAIR",
                                                "Two shops refused",
                                                "RECYCLE",
                                                "Too early")))
                        .expect(201);
        assertEquals("Good enough for the solar store", decided.text("reason"));
        assertEquals("55.6", decided.text("health.retentionPercent"));
        assertEquals(2, decided.at("others").size());
        assertTrue(decided.at("suggestedRoute").isNull(), "AERIS suggests nothing yet");
        List<String> known =
                decided.at("findings").valueStream().map(f -> f.path("code").asString()).toList();
        assertTrue(known.contains("CONDITIONS_MET") && known.contains("NOT_REPEATED"), "" + known);
        assertEquals("Owner who decides", decided.text("person.name"));

        // A new test changes the battery, and nothing about what was known when somebody decided.
        test(battery, 1, 36.0);
        Answer later = as(owner).get("/decisions/" + decided.id()).expect(200);
        assertEquals(decided.body(), later.body());
        assertEquals(
                decided.text("id"),
                as(owner).get("/parts/" + battery).expect(200).text("latestDecision.id"));
        assertTrue(
                history(owner, battery)
                        .contains("Decision: reuse it elsewhere. Good enough for the solar store"));
        assertTrue(
                as(owner)
                        .get("/parts/" + battery + "/integrity")
                        .expect(200)
                        .at("intact")
                        .asBoolean());
    }

    @Test
    void whoDecidesHasSeenTheNewestResult() {
        String old = test(battery, 5, 30.0);
        test(battery, 2, 22.0);
        Map<String, Object> asked = decision("KEEP", "It still flies", old, Map.of());
        as(owner).post("/parts/" + battery + "/decisions", asked).refused(412, "VERSION_CHANGED");
        as(owner)
                .post(
                        "/parts/" + battery + "/decisions",
                        decision("KEEP", "It still flies", null, Map.of()))
                .refused(412, "VERSION_CHANGED");
        UUID untested = workshop.part(organisation, model);
        assertTrue(
                as(owner)
                        .post(
                                "/parts/" + untested + "/decisions",
                                decision("RECYCLE", "It is swollen", null, Map.of()))
                        .expect(201)
                        .at("health")
                        .isNull());
    }

    @Test
    void theFormIsCheckedWordByWord() {
        String result = test(battery, 2, 22.0);
        String at = "/parts/" + battery + "/decisions";
        Map<String, Object> bare = decision("KEEP", "It still flies", result, Map.of());
        bare.remove("others");
        as(owner).post(at, bare).refused(400, "BAD_REQUEST");
        as(owner)
                .post(at, decision("KEEP", "It still flies", result, Map.of("KEEP", "Same thing")))
                .refused(400, "BAD_REQUEST");
        as(owner)
                .post(at, decision("KEEP", "It still flies", result, Map.of("REPAIR", " ")))
                .refused(400, "BAD_REQUEST");
        as(owner).post(at, decision("KEEP", " ", result, Map.of())).refused(400, "BAD_REQUEST");
        assertEquals(0, as(owner).get(at).expect(200).at("items").size());
    }

    @Test
    void onlyWhoMayDecideAndOnlyTheOwner() {
        String result = test(battery, 2, 22.0);
        Person technician = member(as(owner), "Technician who asks", "TECHNICIAN");
        Person guest = person("Guest of the owner");
        UUID shop = organisation(guest, "Shop");
        workshop.share(battery, organisation, shop, true);
        Map<String, Object> asked = decision("KEEP", "It still flies", result, Map.of());
        String at = "/parts/" + battery + "/decisions";
        as(technician).post(at, asked).refused(403, "PERMISSION_MISSING");
        as(guest).post(at, asked).refused(403, "PERMISSION_MISSING");
        String decided = decide(battery, "REPAIR", result).text("id");
        as(technician).get("/decisions/" + decided).expect(200);

        // Decisions and reasons are for the owner. A repair shop reads the tests, and not why the
        // owner decided.
        as(guest).get("/parts/" + battery).expect(200);
        as(guest).get("/decisions/" + decided).refused(404, "NOT_FOUND");
        assertEquals(0, as(guest).get(at).expect(200).at("items").size());
        assertFalse(history(guest, battery).contains("Decision:"));
        assertTrue(as(guest).get("/parts/" + battery).expect(200).at("latestDecision").isNull());
    }

    @Test
    void aBuyerReadsWhyAndNotHowTheSellerFelt() {
        String result = test(battery, 2, 26.0);
        String decided = decide(battery, "REUSE", result).text("id");
        as(owner)
                .post(
                        "/decisions/" + decided + "/opinions",
                        Map.of("opinion", "I would have kept it"))
                .expect(201);
        Person buyer = person("Buyer");
        UUID store = organisation(buyer, "Solar store");
        admin.sql(
                        "UPDATE part_custody SET valid_to = now() WHERE component_instance_id = ? AND valid_to IS NULL")
                .param(battery)
                .update();
        admin.sql(
                        "INSERT INTO part_custody (id, component_instance_id, owner_organisation_id, holder_organisation_id, valid_from) SELECT gen_random_uuid(), ?, ?, ?, max(valid_to) FROM part_custody WHERE component_instance_id = ?")
                .params(battery, store, store, battery)
                .update();
        as(owner)
                .post(
                        "/decisions/" + decided + "/outcomes",
                        Map.of(
                                "outcome",
                                "BETTER",
                                "note",
                                "They paid more than planned",
                                "moneySaved",
                                Map.of("amount", 5200, "currency", "QAR")))
                .expect(201);

        JsonNode seen =
                as(buyer).get("/parts/" + battery + "/decisions").expect(200).at("items").get(0);
        assertEquals("REUSE", seen.path("route").asString());
        assertEquals("Because it is so", seen.path("reason").asString());
        assertEquals("Deciders", seen.path("organisation").path("name").asString());
        assertTrue(seen.path("person").isNull() && seen.path("others").isNull());
        assertEquals(0, seen.path("outcomes").size() + seen.path("opinions").size());
        assertFalse(history(buyer, battery).contains("They paid more"));
        assertFalse(history(buyer, battery).contains("I would have kept it"));
        as(buyer)
                .post("/decisions/" + decided + "/outcomes", Map.of("outcome", "WORSE"))
                .refused(404, "NOT_FOUND");
        assertTrue(
                as(buyer).get("/parts/" + battery).expect(200).at("latestDecision").isNull(),
                "the new owner has not decided anything");
    }

    @Test
    void aNewDecisionReplacesTheOldOneAndBothStay() {
        String result = test(battery, 2, 26.0);
        String first = decide(battery, "KEEP", result).text("id");
        String second = decide(battery, "REPAIR", result).text("id");
        JsonNode all = as(owner).get("/parts/" + battery + "/decisions").expect(200).at("items");
        assertEquals(second, all.get(0).path("id").asString());
        assertEquals(first, all.get(0).path("replaces").asString());
        assertEquals(second, all.get(1).path("replacedBy").asString());
        JsonNode year =
                as(owner)
                        .get("/decisions?year=" + Instant.now().toString().substring(0, 4))
                        .expect(200)
                        .at("items");
        assertEquals(1, year.size(), "in the reports only what counts");
        assertEquals(0, as(owner).get("/decisions?year=2020").expect(200).at("items").size());
        assertEquals(0, as(owner).get("/decisions?route=KEEP").expect(200).at("items").size());
    }

    @Test
    void theSameFormSentTwiceIsOneDecision() {
        String result = test(battery, 2, 26.0);
        Map<String, Object> asked =
                decision("KEEP", "It still flies", result, Map.of("REPAIR", "Too dear"));
        String key = UUID.randomUUID().toString();
        String at = "/parts/" + battery + "/decisions";
        Answer first = as(owner).with("Idempotency-Key", key).post(at, asked).expect(201);
        Answer again = as(owner).with("Idempotency-Key", key).post(at, asked).expect(201);
        assertEquals(first.body(), again.body());
        assertEquals(1, as(owner).get(at).expect(200).at("items").size());
    }

    @Test
    void howItTurnedOutAndWhatAColleagueThinks() {
        String result = test(battery, 2, 26.0);
        String decided = decide(battery, "KEEP", result).text("id");
        Person sami = member(as(owner), "Sami Technician", "TECHNICIAN");
        Person auditor = member(as(owner), "Olaf Auditor", "AUDITOR");
        as(sami).post("/decisions/" + decided + "/outcomes", Map.of("outcome", "WORSE"))
                .refused(403, "PERMISSION_MISSING");
        as(auditor)
                .post("/decisions/" + decided + "/opinions", Map.of("opinion", "No"))
                .refused(400, "BAD_REQUEST");
        as(auditor)
                .post("/decisions/" + decided + "/opinions", Map.of("opinion", "Not so good"))
                .refused(403, "PERMISSION_MISSING");
        as(sami).post(
                        "/decisions/" + decided + "/opinions",
                        Map.of("opinion", "It gets warm", "route", "KEEP"))
                .refused(400, "BAD_REQUEST");
        as(sami).post(
                        "/decisions/" + decided + "/opinions",
                        Map.of("opinion", "It gets warm", "route", "REPAIR"))
                .expect(201);
        as(owner)
                .post(
                        "/decisions/" + decided + "/outcomes",
                        Map.of(
                                "outcome",
                                "WORSE",
                                "note",
                                "It lost ten points",
                                "moneySaved",
                                Map.of("amount", -350.5, "currency", "QAR")))
                .expect(201);
        Answer all = as(owner).get("/decisions/" + decided).expect(200);
        assertEquals("REPAIR", all.text("opinions.0.route"));
        assertEquals("Sami Technician", all.text("opinions.0.person.name"));
        assertEquals("WORSE", all.text("outcomes.0.outcome"));
        assertEquals("-350.5", all.text("outcomes.0.moneySaved.amount"));
        assertEquals("KEEP", all.text("route"), "an opinion changes nothing");
        String story = history(owner, battery);
        assertTrue(
                story.contains("The decision turned out worse than expected. It lost ten points"));
        assertTrue(story.contains("Another opinion: repair it. It gets warm"));
        assertTrue(
                as(owner)
                        .get("/parts/" + battery + "/integrity")
                        .expect(200)
                        .at("intact")
                        .asBoolean());
    }

    @Test
    void earlierDecisionsAboutBatteriesLikeThisOne() {
        String mine = test(battery, 2, 26.0); // 63.4%
        UUID alike = workshop.part(organisation, model);
        UUID other = workshop.part(organisation, model);
        UUID open = workshop.part(organisation, model);
        String close = decide(alike, "REUSE", test(alike, 9, 27.5)).text("id"); // 67.1%
        String far = decide(other, "REUSE", test(other, 9, 34.0)).text("id");
        decide(open, "REUSE", test(open, 9, 26.2));
        for (String id : List.of(close, far))
            as(owner)
                    .post("/decisions/" + id + "/outcomes", Map.of("outcome", "AS_EXPECTED"))
                    .expect(201);
        JsonNode found = as(owner).get("/parts/" + battery + "/precedents").expect(200).at("items");
        assertEquals(1, found.size(), "nearly the same health, and somebody looked back at it");
        assertEquals(close, found.get(0).path("id").asString());
        assertNotNull(mine);
    }

    private HttpResponse<String> table(Person who, String accept) throws Exception {
        return HttpClient.newHttpClient()
                .send(
                        HttpRequest.newBuilder(
                                        URI.create(
                                                "http://127.0.0.1:" + port + "/api/v3/decisions"))
                                .header("Authorization", "Bearer " + who.token())
                                .header("Accept", accept)
                                .build(),
                        HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    }

    @Test
    void theTableForExcelNeverBecomesAFormula() throws Exception {
        String result = test(battery, 2, 26.0);
        as(owner)
                .post(
                        "/parts/" + battery + "/decisions",
                        decision(
                                "KEEP",
                                "=HYPERLINK(\"http://evil.example\";\"Click\")",
                                result,
                                Map.of("REPAIR", "Too dear, and slow")))
                .expect(201);
        HttpResponse<String> table = table(owner, "text/csv");
        assertEquals(200, table.statusCode());
        assertTrue(table.headers().firstValue("Content-Type").orElse("").startsWith("text/csv"));
        assertTrue(
                table.headers()
                        .firstValue("Content-Disposition")
                        .orElse("")
                        .contains("decisions.csv"));
        assertTrue(table.body().startsWith("\uFEFFDecided on,Battery,"));
        assertTrue(
                table.body()
                        .contains(",\"'=HYPERLINK(\"\"http://evil.example\"\";\"\"Click\"\")\","));
        assertTrue(table.body().contains(",\"Repair: Too dear, and slow\",63.4,1.0,no,"));
        // A browser that takes anything gets the list, and only who may export gets the table.
        assertTrue(
                table(owner, "*/*")
                        .headers()
                        .firstValue("Content-Type")
                        .orElse("")
                        .contains("json"));
        Person technician = member(as(owner), "Technician without table", "TECHNICIAN");
        assertEquals(403, table(technician, "text/csv").statusCode());
    }
}
