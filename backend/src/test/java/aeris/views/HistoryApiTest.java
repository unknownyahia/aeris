package aeris.views;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.shared.TestDatabase;
import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

/** Everything that happened, for everybody who may see it, and the proof that nobody changed it. */
class HistoryApiTest extends ApiTest {
    private static final Instant NOW = Instant.now().truncatedTo(ChronoUnit.SECONDS);
    @Autowired private JdbcTemplate old;
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID battery;
    private UUID drone;
    private UUID installation;
    private String test;

    @BeforeEach
    void aBatteryWithAPast() {
        workshop = new Workshop(admin);
        owner = person("Owner of the past");
        organisation = organisation(owner, "Past");
        battery = workshop.part(organisation, workshop.model());
        drone = workshop.drone(organisation);
        installation = workshop.install(battery, drone, daysAgo(30));
        UUID bench = as(owner).post("/sources", tester()).expect(201).id();
        as(owner)
                .post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .expect(200);
        test =
                as(owner)
                        .post(
                                "/parts/" + battery + "/evidence",
                                capacityTest(bench, daysAgo(20), 34.0))
                        .expect(201)
                        .text("evidence.id");
        workshop.remove(installation, daysAgo(10));
    }

    private static Instant daysAgo(int days) {
        return NOW.minus(days, ChronoUnit.DAYS);
    }

    private static List<String> texts(Answer history) {
        return history.at("items").valueStream().map(i -> i.path("text").asString()).toList();
    }

    private String code(String table, UUID id) {
        return admin.sql("SELECT public_code FROM " + table + " WHERE id = ?")
                .param(id)
                .query(String.class)
                .single();
    }

    private String number() {
        return admin.sql("SELECT serial_number FROM component_instance WHERE id = ?")
                .param(battery)
                .query(String.class)
                .single();
    }

    @Test
    void theHistorySaysWhatHappenedAndWhereItIsSealed() {
        String flying = code("drone", drone);
        String registered = "Registered with the number " + number();
        Answer history = as(owner).get("/parts/" + battery + "/history").expect(200);
        assertEquals(
                List.of(
                        "Taken out of " + flying,
                        "Capacity test: 34.0 ± 0.4 Ah, 83% left",
                        "Put into " + flying,
                        registered),
                texts(history));
        assertEquals(
                List.of(
                        "الإخراج من " + flying,
                        "اختبار السعة: 34.0 ± 0.4 Ah، تبقّى 83%",
                        "التركيب في " + flying,
                        "التسجيل بالرقم " + number()),
                texts(
                                as(owner)
                                        .with("Accept-Language", "ar-QA,ar;q=0.9,en;q=0.8")
                                        .get("/parts/" + battery + "/history")
                                        .expect(200))
                        .stream()
                        .map(says -> says.replaceAll("[\u2068\u2069]", ""))
                        .toList());
        assertEquals("Past", history.text("items.1.organisation.name"));
        assertEquals("Owner of the past", history.text("items.1.person.name"));
        assertEquals(1, history.at("items.3.sealPosition").asInt());
        assertTrue(
                history.at("items")
                        .valueStream()
                        .allMatch(i -> i.path("sealPosition").asInt() > 0));

        Answer ofDrone = as(owner).get("/drones/" + drone + "/history").expect(200);
        assertEquals(
                List.of(code("component_instance", battery) + " tested: 34.0 ± 0.4 Ah, 83% left"),
                texts(ofDrone));
        assertEquals(battery.toString(), ofDrone.text("items.0.part.id"));

        Answer first = as(owner).get("/parts/" + battery + "/history?limit=3").expect(200);
        Answer second =
                as(owner)
                        .get("/parts/" + battery + "/history?limit=3&cursor=" + first.text("next"))
                        .expect(200);
        assertEquals(List.of(registered), texts(second));
        assertTrue(second.at("next").isNull());
        as(owner).get("/parts/" + battery + "/history?cursor=nonsense").refused(400, "BAD_REQUEST");
    }

    @Test
    void anOrganisationKeepsItsPastToo() {
        Person ann = person("Ann");
        organisation(ann, "Farm");
        UUID north =
                as(ann).post("/fleets", Map.of("code", "NORTH", "name", "North field"))
                        .expect(201)
                        .id();
        as(ann).patch("/fleets/" + north, Map.of("name", "North farm")).expect(200);
        as(ann).patch("/organisation", Map.of("name", "Farm of Doha")).expect(200);
        Person tom = member(as(ann), "Tom", "TECHNICIAN");
        String member = as(ann).get("/members").expect(200).text("items.1.id");
        String assessor =
                as(ann).patch("/members/" + member, Map.of("role", "ASSESSOR"))
                        .expect(200)
                        .text("id");
        String now =
                as(ann).patch("/members/" + assessor, Map.of("fleets", List.of(north)))
                        .expect(200)
                        .text("id");
        UUID bench =
                as(ann).post(
                                "/sources",
                                Map.of(
                                        "kind",
                                        "BENCH_TESTER",
                                        "name",
                                        "Bench 1",
                                        "calibrationReference",
                                        "CAL-1",
                                        "calibratedUntil",
                                        "2027-01-31"))
                        .expect(201)
                        .id();
        as(ann).patch(
                        "/sources/" + bench,
                        Map.of("calibrationReference", "CAL-2", "calibratedUntil", "2030-01-31"))
                .expect(200);
        as(ann).patch("/sources/" + bench, Map.of("active", false)).expect(200);
        UUID quad = as(ann).post("/drone-models", model(1)).expect(201).id();
        as(ann).seen("\"1\"").put("/drone-models/" + quad, model(2)).expect(200);
        as(ann).seen("\"2\"").put("/drone-models/" + quad, model(1)).expect(200);

        // Everybody in the organisation reads it, also somebody who sees one fleet only.
        Answer all = as(tom).get("/organisation/history").expect(200);
        assertEquals(
                List.of(
                        "Halden Quad: places gone, Battery 2",
                        "Halden Quad: new places, Battery 2",
                        "New drone model: Halden Quad",
                        "Bench 1 is switched off",
                        "Bench 1: calibrated until 31 January 2030. Before: until 31 January 2027",
                        "Bench 1: certificate CAL-2. Before: CAL-1",
                        "New test device: Bench 1",
                        "Tom sees only North farm now. Before: all fleets",
                        "Tom is assessor now. Before: technician",
                        "Tom belongs to the organisation now, as technician",
                        "The organisation is called Farm of Doha now. Before: Farm",
                        "The fleet is called North farm now. Before: North field",
                        "New fleet: North farm",
                        "Ann belongs to the organisation now, as owner"),
                texts(all));
        assertTrue(
                all.at("items")
                        .valueStream()
                        .allMatch(i -> "Ann".equals(i.path("person").path("name").asString())));
        assertTrue(
                as(tom).with("Accept-Language", "ar")
                        .get("/organisation/history?limit=1")
                        .expect(200)
                        .text("items.0.text")
                        .contains("أماكن أُزيلت"));

        as(ann).delete("/members/" + now).expect(204);
        Answer first = as(ann).get("/organisation/history?limit=1").expect(200);
        assertEquals("Tom has no access any more. Before: assessor", first.text("items.0.text"));
        assertEquals(
                List.of("Halden Quad: places gone, Battery 2"),
                texts(
                        as(ann).get("/organisation/history?limit=1&cursor=" + first.text("next"))
                                .expect(200)));
        assertFalse(
                texts(as(owner).get("/organisation/history").expect(200)).stream()
                        .anyMatch(t -> t.contains("Farm")),
                "nobody reads the past of another organisation");
    }

    private static Map<String, Object> model(int batteries) {
        return Map.of("maker", "Halden", "name", "Quad", "batteries", batteries, "motors", 4);
    }

    @Test
    void strangersLearnNothingAndGuestsSeeNoDrone() {
        Person mechanic = person("Mechanic");
        UUID shop = organisation(mechanic, "Shop");
        for (String address :
                List.of(
                        "/parts/" + battery + "/history",
                        "/parts/" + battery + "/integrity",
                        "/drones/" + drone + "/history",
                        "/drones/" + drone + "/integrity"))
            as(mechanic).get(address).refused(404, "NOT_FOUND");

        workshop.share(battery, organisation, shop, false);
        Answer history = as(mechanic).get("/parts/" + battery + "/history").expect(200);
        assertEquals("Taken out of a drone of another organisation", texts(history).getFirst());
        assertFalse(history.raw().body().contains(code("drone", drone)));
        assertFalse(history.raw().body().contains(drone.toString()));
        assertFalse(
                history.raw().body().contains("Owner of the past"),
                "the organisation, not the person");
        as(mechanic).get("/parts/" + battery + "/integrity").expect(200);
        as(mechanic).get("/drones/" + drone + "/history").refused(404, "NOT_FOUND");
    }

    @Test
    void whoBuysABatteryReadsItsTechnicalPast() {
        Person buyer = person("Buyer");
        UUID farm = organisation(buyer, "Farm");
        admin.sql(
                        "UPDATE part_custody SET valid_to = ? WHERE component_instance_id = ? AND valid_to IS NULL")
                .params(java.sql.Timestamp.from(daysAgo(5)), battery)
                .update();
        admin.sql(
                        "INSERT INTO part_custody (id, component_instance_id, owner_organisation_id, holder_organisation_id, valid_from, reason) VALUES (gen_random_uuid(), ?, ?, ?, ?, 'Too old for us')")
                .params(battery, farm, farm, java.sql.Timestamp.from(daysAgo(5)))
                .update();
        assertEquals(
                List.of(
                        "Sold to Farm. Too old for us",
                        "Taken out of a drone of another organisation",
                        "Capacity test: 34.0 ± 0.4 Ah, 83% left",
                        "Put into a drone of another organisation",
                        "Registered with the number " + number()),
                texts(as(buyer).get("/parts/" + battery + "/history").expect(200)));
        Answer part = as(buyer).get("/parts/" + battery).expect(200);
        assertEquals(
                List.of(
                        "IN_STOCK",
                        "WITH_OTHER_ORGANISATION",
                        "INSTALLED",
                        "WITH_OTHER_ORGANISATION"),
                part.at("stays").valueStream().map(s -> s.path("state").asString()).toList());
        assertTrue(part.at("stays.2.drone").isNull());
        as(owner).get("/parts/" + battery + "/history").refused(404, "NOT_FOUND");
    }

    @Test
    void aSecretChangeIsSeenAtTheNextLook() {
        Answer before = as(owner).get("/parts/" + battery + "/integrity").expect(200);
        assertTrue(before.at("intact").asBoolean());
        assertEquals(
                8,
                before.at("records").asInt(),
                "part, number, owner, the part with its owner, installed, test, result, removed");
        assertEquals(0, before.at("problems").size());

        TestDatabase.withoutHistoryRules(
                old,
                "UPDATE evidence_value SET value = 39 WHERE evidence_id = ? AND property_code = 'DISCHARGE_CAPACITY'",
                UUID.fromString(test));
        Answer after = as(owner).get("/parts/" + battery + "/integrity").expect(200);
        assertFalse(after.at("intact").asBoolean());
        assertEquals("a test", after.text("problems.0.record"));
        assertEquals("the record was changed", after.text("problems.0.problem"));
        assertEquals(6, after.at("problems.0.position").asInt(), "in that order");

        TestDatabase.withoutHistoryRules(
                old,
                "UPDATE component_installation SET slot_code = 'X' WHERE id = ?",
                installation);
        assertEquals(
                2,
                as(owner)
                        .get("/parts/" + battery + "/integrity")
                        .expect(200)
                        .at("problems")
                        .size());
        assertFalse(
                as(owner)
                        .get("/drones/" + drone + "/integrity")
                        .expect(200)
                        .at("intact")
                        .asBoolean());
    }
}
