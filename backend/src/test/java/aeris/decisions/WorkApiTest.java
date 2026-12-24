package aeris.decisions;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.decisions.application.WorkRounds;
import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.JsonNode;

/** One list of what needs a person. Everything in it comes by itself, and goes when its reason is gone. */
class WorkApiTest extends ApiTest {
    @Autowired private WorkRounds rounds;
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID model;
    private UUID bench;

    @BeforeEach
    void anOrganisationWithATester() {
        workshop = new Workshop(admin);
        owner = person("Owner of the queue");
        organisation = organisation(owner, "Queue");
        model = workshop.model();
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

    private UUID battery() {
        return workshop.part(organisation, model);
    }

    private Answer test(UUID part, int daysAgo, double capacity) {
        return as(owner)
                .post(
                        "/parts/" + part + "/evidence",
                        capacityTest(bench, daysAgo(daysAgo), capacity))
                .expect(201);
    }

    private JsonNode queue(Person who) {
        return as(who).get("/work-items").expect(200).at("items");
    }

    private List<String> kinds() {
        return queue(owner)
                .valueStream()
                .map(i -> i.path("kind").asString() + " " + i.path("part").path("id").asString())
                .toList();
    }

    private String only(String kind, UUID part) {
        List<JsonNode> found =
                queue(owner)
                        .valueStream()
                        .filter(i ->
                                i.path("kind").asString().equals(kind)
                                        && i.path("part").path("id").asString().equals("" + part))
                        .toList();
        assertEquals(1, found.size(), kind + " in " + kinds());
        return found.getFirst().path("id").asString();
    }

    private void decide(UUID part, String route) {
        Map<String, Object> body = new HashMap<>();
        body.put("route", route);
        body.put("reason", "Because it is so");
        body.put("assessmentId", null);
        String result = as(owner).get("/parts/" + part).expect(200).text("health.assessmentId");
        if (!result.isEmpty()) body.put("assessmentId", result);
        body.put("others", List.of());
        as(owner).post("/parts/" + part + "/decisions", body).expect(201);
    }

    @Test
    void aWeakBatteryAppearsAtOnceAndGoesWithTheDecision() {
        UUID battery = battery();
        assertEquals(List.of(), kinds());
        test(battery, 1, 22.8);
        assertEquals(List.of("DECISION_NEEDED " + battery), kinds(), "nobody waits for the hour");
        test(battery, 0, 22.9);
        assertEquals(1, kinds().size(), "and only once");
        decide(battery, "REPAIR");
        assertEquals(List.of(), kinds());
        JsonNode done = as(owner).get("/work-items?status=DONE").expect(200).at("items");
        assertEquals(1, done.size());
        rounds.run();
        assertEquals(List.of(), kinds(), "the round finds nothing else");
    }

    @Test
    void aTestThatIsDue() {
        UUID used = battery();
        UUID fresh = battery();
        UUID old = battery();
        test(old, 181, 38.0);
        workshop.install(used, workshop.drone(organisation), daysAgo(3));
        assertEquals(List.of("TEST_DUE " + old), kinds());
        rounds.run();
        assertEquals(
                List.of("TEST_DUE " + used, "TEST_DUE " + old),
                kinds(),
                "the one that flies first, and nothing about " + fresh);
        test(old, 0, 37.8);
        test(used, 0, 38.8);
        assertEquals(List.of(), kinds());
    }

    @Test
    void whoSaysTestItAgainGetsATest() {
        UUID battery = battery();
        test(battery, 2, 22.8);
        decide(battery, "TEST_AGAIN");
        assertEquals(List.of("TEST_DUE " + battery), kinds());
        test(battery, 0, 23.0);
        assertEquals(List.of("DECISION_NEEDED " + battery), kinds());
        assertEquals(
                "TEST_AGAIN",
                queue(owner).get(0).path("decision").path("route").asString(),
                "the last decision stands there");
    }

    @Test
    void aWrongTestBringsTheDecisionBack() {
        UUID battery = battery();
        String wrong = test(battery, 2, 22.8).text("evidence.id");
        decide(battery, "RECYCLE");
        assertEquals(List.of(), kinds());
        as(owner)
                .post(
                        "/evidence/" + wrong + "/corrections",
                        Map.of(
                                "reason",
                                "Two digits were the wrong way round",
                                "evidence",
                                capacityTest(bench, daysAgo(2), 38.2)))
                .expect(201);
        assertEquals(List.of("DECISION_NEEDED " + battery), kinds());
        JsonNode item = queue(owner).get(0);
        assertEquals("RECYCLE", item.path("decision").path("route").asString());
        assertEquals("GOOD", item.path("health").path("word").asString());
        rounds.run();
        assertEquals(1, kinds().size(), "it stays until somebody has looked again");
        decide(battery, "KEEP");
        assertEquals(List.of(), kinds());
    }

    @Test
    void whatHasToLeaveADroneIsWorkUntilItIsOut() {
        UUID battery = battery();
        UUID drone = workshop.drone(organisation);
        workshop.install(battery, drone, daysAgo(30));
        Person sami = member(as(owner), "Sami with the tools", "TECHNICIAN");
        test(battery, 1, 22.8);
        decide(battery, "REUSE");
        assertEquals(List.of("TAKE_OUT " + battery), kinds());
        JsonNode item = queue(sami).get(0);
        assertTrue(item.path("mine").asBoolean(), "whoever swaps batteries finds it");
        assertEquals("REUSE", item.path("decision").path("route").asString());
        assertEquals("BATTERY_PRIMARY", item.path("where").path("drone").path("slot").asString());
        Answer page = as(sami).get("/drones/" + drone).expect(200);
        assertEquals(1, page.at("openWork").asInt(), "this drone is not ready");
        assertEquals(
                "TAKE_OUT",
                as(sami).get("/drones")
                        .expect(200)
                        .at("items")
                        .get(0)
                        .path("nextWork")
                        .path("kind")
                        .asString());

        Map<String, Object> nothing = new HashMap<>();
        nothing.put("partId", null);
        as(sami).seen(page.version())
                .put("/drones/" + drone + "/slots/BATTERY_PRIMARY", nothing)
                .expect(200);
        assertEquals(List.of(), kinds(), "nobody ticks it off");
        rounds.run();
        assertEquals(List.of(), kinds());
    }

    @Test
    void aKindOfANewerAerisIsLeftOutAndBreaksNothing() {
        UUID battery = battery();
        test(battery, 1, 22.8);
        String rule =
                admin.sql(
                                "SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'work_item_kind_check'")
                        .query(String.class)
                        .single();
        admin.sql("ALTER TABLE work_item DROP CONSTRAINT work_item_kind_check").update();
        try {
            admin.sql(
                            "INSERT INTO work_item (id, organisation_id, component_instance_id, kind) VALUES (gen_random_uuid(), ?, ?, 'FROM_TOMORROW')")
                    .params(organisation, battery)
                    .update();
            assertEquals(List.of("DECISION_NEEDED " + battery), kinds());
            as(owner).get("/drones").expect(200);
        } finally {
            admin.sql("DELETE FROM work_item WHERE kind = 'FROM_TOMORROW'").update();
            admin.sql("ALTER TABLE work_item ADD CONSTRAINT work_item_kind_check " + rule).update();
        }
    }

    @Test
    void afterNinetyDaysAerisAsksHowItWent() {
        UUID battery = battery();
        UUID decision = UUID.randomUUID();
        admin.sql(
                        "INSERT INTO decision (id, component_instance_id, route, reason, organisation_id, decided_by, decided_at) SELECT ?, ?, 'REPAIR', 'One weak cell', ?, person_id, ? FROM membership WHERE organisation_id = ?")
                .params(decision, battery, organisation, Timestamp.from(daysAgo(91)), organisation)
                .update();
        rounds.run();
        assertEquals(List.of("OUTCOME_MISSING " + battery), kinds());
        assertEquals(
                decision.toString(), queue(owner).get(0).path("decision").path("id").asString());
        as(owner)
                .post("/decisions/" + decision + "/outcomes", Map.of("outcome", "AS_EXPECTED"))
                .expect(201);
        assertEquals(List.of(), kinds());
    }

    @Test
    void whatIsPutAsideStaysThereUntilSomethingNewHappens() {
        UUID battery = battery();
        test(battery, 1, 22.8);
        String item = only("DECISION_NEEDED", battery);
        as(owner)
                .patch("/work-items/" + item, Map.of("dismissReason", " "))
                .refused(400, "BAD_REQUEST");
        Answer aside =
                as(owner)
                        .patch(
                                "/work-items/" + item,
                                Map.of("dismissReason", "It goes to the museum"))
                        .expect(200);
        assertEquals("DISMISSED", aside.text("status"));
        assertEquals("It goes to the museum", aside.text("dismissReason"));
        rounds.run();
        assertEquals(List.of(), kinds());
        as(owner)
                .patch("/work-items/" + item, Map.of("dismissReason", "Again"))
                .refused(412, "VERSION_CHANGED");
        test(battery, 0, 20.0);
        assertEquals(List.of("DECISION_NEEDED " + battery), kinds(), "that is a new test");
    }

    @Test
    void everybodySeesFirstWhatTheyCanSolve() {
        UUID weak = battery();
        UUID due = battery();
        test(weak, 1, 22.8);
        test(due, 190, 38.0);
        Person sami = member(as(owner), "Sami in the workshop", "TECHNICIAN");
        Person auditor = member(as(owner), "Olaf Auditor", "AUDITOR");
        JsonNode his = queue(sami);
        assertEquals("TEST_DUE", his.get(0).path("kind").asString());
        assertTrue(his.get(0).path("mine").asBoolean());
        assertEquals("DECISION_NEEDED", his.get(1).path("kind").asString());
        assertFalse(his.get(1).path("mine").asBoolean());
        assertEquals("DECISION_NEEDED", queue(owner).get(0).path("kind").asString());
        assertEquals(1, as(sami).get("/me").expect(200).at("openWork").asInt());
        assertEquals(2, as(owner).get("/me").expect(200).at("openWork").asInt());
        assertEquals(0, as(auditor).get("/me").expect(200).at("openWork").asInt());
        String decision = only("DECISION_NEEDED", weak);
        as(sami).patch("/work-items/" + decision, Map.of("dismissReason", "Not needed"))
                .refused(403, "PERMISSION_MISSING");

        // The owner gives the test to Sami. Then it does not wait for the owner any more.
        String test = only("TEST_DUE", due);
        String id = as(sami).get("/me").expect(200).text("id");
        Answer given = as(owner).patch("/work-items/" + test, Map.of("assignedTo", id)).expect(200);
        assertEquals("Sami in the workshop", given.text("assignedTo.name"));
        assertEquals(
                as(owner).get("/me").expect(200).text("id"),
                as(sami).get("/work-items/" + test).expect(200).text("given.by.id"),
                "Sami sees who gave it to him");
        assertFalse(given.at("mine").asBoolean());
        assertEquals(1, as(owner).get("/me").expect(200).at("openWork").asInt());
        assertEquals(1, as(sami).get("/me").expect(200).at("openWork").asInt());
        as(owner)
                .patch("/work-items/" + test, Map.of("assignedTo", UUID.randomUUID()))
                .refused(404, "NOT_FOUND");
        Map<String, Object> nobody = new HashMap<>();
        nobody.put("assignedTo", null);
        assertTrue(
                as(owner)
                        .patch("/work-items/" + test, nobody)
                        .expect(200)
                        .at("assignedTo")
                        .isNull());
    }

    @Test
    void nothingWaitsForSomebodyWhoCannotSolveIt() {
        UUID weak = battery();
        test(weak, 1, 22.8);
        String item = only("DECISION_NEEDED", weak);
        Person sami = member(as(owner), "Sami cannot decide", "TECHNICIAN");
        Person noor = member(as(owner), "Noor can decide", "ASSESSOR");
        assertEquals(
                List.of("Noor can decide ASSESSOR", "Owner of the queue OWNER"),
                as(owner)
                        .get("/work-items/" + item + "/people")
                        .expect(200)
                        .at("items")
                        .valueStream()
                        .map(c ->
                                c.path("person").path("name").asString()
                                        + " "
                                        + c.path("role").asString())
                        .toList());
        as(owner)
                .patch(
                        "/work-items/" + item,
                        Map.of("assignedTo", as(sami).get("/me").expect(200).text("id")))
                .refused(404, "NOT_FOUND");
        String noorsId = as(noor).get("/me").expect(200).text("id");
        as(owner).patch("/work-items/" + item, Map.of("assignedTo", noorsId)).expect(200);
        assertEquals(0, as(owner).get("/me").expect(200).at("openWork").asInt());
        admin.sql("UPDATE membership SET ended_at = now() WHERE person_id = ?::uuid")
                .param(noorsId)
                .update();
        rounds.run();
        assertEquals(1, as(owner).get("/me").expect(200).at("openWork").asInt(), "Noor has left");
        assertTrue(queue(owner).get(0).path("assignedTo").isNull());
    }

    @Test
    void theMostUrgentStandsFirst() {
        UUID shelf = battery();
        UUID flying = battery();
        UUID worse = battery();
        UUID due = battery();
        workshop.install(flying, workshop.drone(organisation), daysAgo(30));
        test(shelf, 1, 24.0);
        test(flying, 1, 30.0);
        test(worse, 1, 18.0);
        test(due, 200, 38.0);
        assertEquals(
                List.of(
                        "DECISION_NEEDED " + flying,
                        "DECISION_NEEDED " + worse,
                        "DECISION_NEEDED " + shelf,
                        "TEST_DUE " + due),
                kinds());
        List<String> inPages = new ArrayList<>();
        String cursor = "";
        while (cursor != null) {
            Answer page = as(owner).get("/work-items?limit=1" + cursor).expect(200);
            page.at("items")
                    .forEach(i ->
                            inPages.add(
                                    i.path("kind").asString()
                                            + " "
                                            + i.path("part").path("id").asString()));
            cursor = page.at("next").isNull() ? null : "&cursor=" + page.text("next");
        }
        assertEquals(kinds(), inPages);
        assertEquals(1, as(owner).get("/work-items?kind=TEST_DUE").expect(200).at("items").size());
    }

    @Test
    void whatComesLaterAndWhatWasDone() {
        UUID soon = battery();
        UUID later = battery();
        test(soon, 170, 38.0);
        test(later, 5, 38.0);
        decide(later, "KEEP");
        Answer all = as(owner).get("/work-items").expect(200);
        assertEquals(0, all.at("items").size());
        assertEquals(
                List.of("TEST_DUE " + soon, "OUTCOME_MISSING " + later, "TEST_DUE " + later),
                all.at("later")
                        .valueStream()
                        .map(l ->
                                l.path("kind").asString()
                                        + " "
                                        + l.path("part").path("id").asString())
                        .toList());
        assertEquals(2, all.at("thisWeek.tests").asInt());
        assertEquals(1, all.at("thisWeek.decisions").asInt());
        assertEquals(0, all.at("thisWeek.swaps").asInt());
    }

    @Test
    void twoServersWriteOneToDo() {
        List<UUID> batteries = new ArrayList<>();
        for (int i = 0; i < 12; i++) {
            UUID battery = battery();
            workshop.install(battery, workshop.drone(organisation), daysAgo(2));
            batteries.add(battery);
        }
        CompletableFuture<?>[] servers = new CompletableFuture[4];
        for (int i = 0; i < servers.length; i++)
            servers[i] = CompletableFuture.runAsync(rounds::run);
        CompletableFuture.allOf(servers).join();
        rounds.run();
        assertEquals(batteries.size(), queue(owner).size());
        assertEquals(
                batteries.size(),
                admin.sql("SELECT count(*) FROM work_item WHERE organisation_id = ?")
                        .param(organisation)
                        .query(Integer.class)
                        .single());
    }

    @Test
    void nobodySeesTheToDosOfOthers() {
        UUID battery = battery();
        test(battery, 1, 22.8);
        String item = only("DECISION_NEEDED", battery);
        Person stranger = person("Stranger");
        organisation(stranger, "Elsewhere");
        as(stranger).get("/work-items/" + item).refused(404, "NOT_FOUND");
        as(stranger)
                .patch("/work-items/" + item, Map.of("dismissReason", "Mine"))
                .refused(404, "NOT_FOUND");
        assertEquals(0, queue(stranger).size());
        // A shop that has a permission for the battery tests it, and the to-do is the owner's.
        Person shop = person("Shop");
        workshop.share(battery, organisation, organisation(shop, "Shop"), true);
        UUID theirs = as(shop).post("/sources", tester()).expect(201).id();
        as(shop).post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .expect(200);
        as(shop).post("/parts/" + battery + "/evidence", capacityTest(theirs, daysAgo(0), 20.0))
                .expect(201);
        assertEquals(0, queue(shop).size());
        rounds.run();
        assertEquals(1, kinds().size());
    }

    @Test
    void aTechnicianWithOneFleetHasNothingToDoWithTheOthers() {
        UUID north = fleet("NORTH");
        UUID south = fleet("SOUTH");
        UUID battery = battery();
        UUID drone = workshop.drone(organisation);
        admin.sql("UPDATE drone SET fleet_id = ? WHERE id = ?").params(north, drone).update();
        workshop.install(battery, drone, daysAgo(20));
        rounds.run();
        Person technician = member(as(owner), "Technician of the south", "TECHNICIAN");
        assertEquals(1, queue(technician).size());
        admin.sql(
                        "INSERT INTO membership_fleet (membership_id, fleet_id) SELECT m.id, ? FROM membership m JOIN person p ON p.id = m.person_id WHERE p.subject = ?")
                .params(south, technician.subject())
                .update();
        assertEquals(0, queue(technician).size());
        assertEquals(0, as(technician).get("/me").expect(200).at("openWork").asInt());
        String item = only("TEST_DUE", battery);
        assertEquals(
                1,
                as(owner).get("/work-items/" + item + "/people").expect(200).at("items").size(),
                "and nobody can give it to this technician");
    }

    private UUID fleet(String code) {
        return as(owner)
                .post("/fleets", Map.of("code", code, "name", "Fleet " + code))
                .expect(201)
                .id();
    }
}
