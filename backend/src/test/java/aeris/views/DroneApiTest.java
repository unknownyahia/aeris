package aeris.views;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** One drone: what is in it, and what is known about that. */
class DroneApiTest extends ApiTest {
    private static final Instant TESTED =
            Instant.now().minus(3, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID drone;
    private UUID bench;

    @BeforeEach
    void anEmptyDrone() {
        workshop = new Workshop(admin);
        owner = person("Owner of the drone");
        organisation = organisation(owner, "Drones");
        drone = workshop.drone(organisation);
        bench = as(owner).post("/sources", tester()).expect(201).id();
        as(owner)
                .post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .expect(200);
    }

    private Answer drone() {
        return as(owner).get("/drones/" + drone).expect(200);
    }

    @Test
    void aDroneWithOnlyItsBatteryAssessedShowsAUsefulResult() {
        UUID battery = workshop.part(organisation, workshop.model());
        workshop.install(battery, drone, Instant.parse("2026-01-10T08:00:00Z"));
        Answer before = drone();
        assertEquals("BATTERY_PRIMARY", before.text("slots.0.code"), "the battery stands first");
        assertEquals(battery.toString(), before.text("slots.0.part.id"));
        assertEquals("2026-01-10T08:00:00Z", before.text("slots.0.since"));
        assertTrue(before.at("slots.0.health").isNull(), "nobody has tested it yet");
        assertTrue(before.at("nextTestDue").isNull());

        as(owner)
                .post("/parts/" + battery + "/evidence", capacityTest(bench, TESTED, 34.0))
                .expect(201);
        Answer now = drone();
        assertEquals("82.9", now.text("slots.0.health.retentionPercent"));
        assertEquals("GOOD", now.text("slots.0.health.word"));
        assertEquals(
                LocalDate.ofInstant(TESTED, ZoneId.of("Asia/Qatar")).plusDays(180).toString(),
                now.text("nextTestDue"));
        List<JsonNode> others = now.at("slots").valueStream().skip(1).toList();
        assertFalse(others.isEmpty());
        for (JsonNode slot : others) {
            assertTrue(slot.get("part").isNull(), "an empty place says so");
            assertTrue(slot.get("health").isNull(), "and nobody invents a number for it");
        }
        assertEquals("\"1\"", now.version());
        assertEquals("Drones", now.text("owner.name"));
    }

    @Test
    void theToDosOfTheDroneAndOfWhatIsInItAreCounted() {
        UUID battery = workshop.part(organisation, workshop.model());
        UUID onTheShelf = workshop.part(organisation, workshop.model());
        workshop.install(battery, drone, Instant.parse("2026-01-10T08:00:00Z"));
        assertEquals(0, drone().at("openWork").asInt());
        for (UUID part : List.of(battery, onTheShelf))
            admin.sql(
                            "INSERT INTO work_item (id, organisation_id, component_instance_id, kind) VALUES (gen_random_uuid(), ?, ?, 'TEST_DUE')")
                    .params(organisation, part)
                    .update();
        assertEquals(1, drone().at("openWork").asInt());
    }

    @Test
    void oneLineOfTheFleetSaysWhatIsInADroneAndWhatItNeeds() {
        UUID battery = workshop.part(organisation, workshop.model());
        UUID empty = workshop.drone(organisation);
        as(owner)
                .seen("\"1\"")
                .put(
                        "/drones/" + drone + "/slots/BATTERY_PRIMARY",
                        Map.of("partId", battery, "at", TESTED.minusSeconds(60)))
                .expect(200);
        as(owner)
                .post("/parts/" + battery + "/evidence", capacityTest(bench, TESTED, 22.0))
                .expect(201);
        Answer all = as(owner).get("/drones").expect(200);
        assertEquals(2, all.at("counts.all").asInt());
        assertEquals(1, all.at("counts.weak").asInt());
        assertEquals(1, all.at("counts.none").asInt(), "nobody knows a drone without a battery");
        JsonNode line = line(all, drone);
        assertEquals(battery.toString(), line.at("/battery/partId").asString());
        assertEquals("WEAK", line.at("/battery/health/word").asString());
        assertEquals(1, line.path("slotsFilled").asInt());
        assertEquals(1, line.path("partsAssessed").asInt());
        assertEquals("DECISION_NEEDED", line.at("/nextWork/kind").asString());
        assertEquals(battery.toString(), line.at("/nextWork/partId").asString());
        assertEquals("Battery put in", line.at("/lastChange/text").asString());
        JsonNode other = line(all, empty);
        assertTrue(other.path("battery").isNull() && other.path("nextWork").isNull());

        assertEquals(1, as(owner).get("/drones?health=WEAK").expect(200).at("items").size());
        Answer none = as(owner).get("/drones?health=NOT_ENOUGH_DATA").expect(200);
        assertEquals(empty.toString(), none.text("items.0.id"));
        assertEquals(2, none.at("counts.all").asInt(), "the counts do not follow this filter");
    }

    /** A drone flies as well as its worst battery. So the line shows that one, and says that there are more. */
    @Test
    void ofTwoBatteriesTheOneThatNeedsALookCounts() {
        UUID pair =
                as(owner)
                        .post(
                                "/drone-models",
                                Map.of(
                                        "maker",
                                        "Halden",
                                        "name",
                                        "Pair",
                                        "batteries",
                                        2,
                                        "motors",
                                        0))
                        .expect(201)
                        .id();
        UUID twin =
                as(owner)
                        .post(
                                "/drones",
                                Map.of("modelId", pair, "code", "TWIN-1", "serialNumber", "T-1"))
                        .expect(201)
                        .id();
        UUID good = workshop.part(organisation, workshop.model());
        UUID other = workshop.part(organisation, workshop.model());
        Instant before = TESTED.minus(30, ChronoUnit.DAYS);
        workshop.install(good, twin, "BATTERY_1", before);
        as(owner)
                .post("/parts/" + good + "/evidence", capacityTest(bench, TESTED, 40.0))
                .expect(201);
        JsonNode alone = line(as(owner).get("/drones").expect(200), twin);
        assertEquals(
                "GOOD 0",
                alone.at("/battery/health/word").asString() + " " + alone.path("moreBatteries"));

        workshop.install(other, twin, "BATTERY_2", before);
        Answer untested = as(owner).get("/drones?health=NOT_ENOUGH_DATA").expect(200);
        assertEquals(other.toString(), line(untested, twin).at("/battery/partId").asString());
        assertEquals("1", line(untested, twin).path("moreBatteries").toString());
        as(owner)
                .post("/parts/" + other + "/evidence", capacityTest(bench, TESTED, 22.0))
                .expect(201);
        Answer weak = as(owner).get("/drones?health=WEAK").expect(200);
        assertEquals("WEAK", line(weak, twin).at("/battery/health/word").asString());
        assertEquals(1, weak.at("counts.weak").asInt());

        // Only this one has something to do. The number says so for all of them, also when the page
        // is short.
        assertEquals(1, weak.at("withWork").asInt());
        Answer work = as(owner).get("/drones?withWork=true&limit=1").expect(200);
        assertEquals(twin.toString(), work.text("items.0.id"));
        assertTrue(work.at("next").isNull());
        assertEquals(2, work.at("counts.all").asInt());
        String code = as(owner).get("/parts/" + good).expect(200).text("code");
        assertEquals(
                twin.toString(),
                as(owner).get("/drones?search=" + code).expect(200).text("items.0.id"),
                "each of the two batteries finds it");
    }

    private static JsonNode line(Answer list, UUID drone) {
        return list.at("items")
                .valueStream()
                .filter(one -> one.path("id").asString().equals(drone.toString()))
                .findFirst()
                .orElseThrow();
    }

    /** Drones have no labels yet. The battery that comes out has one, and it is what somebody can scan at the drone. */
    @Test
    void aDroneIsFoundByItsNumbersAndByTheLabelOfItsBattery() {
        UUID battery =
                as(owner)
                        .post(
                                "/parts",
                                Map.of(
                                        "typeId",
                                        workshop.model(),
                                        "identifiers",
                                        List.of(
                                                Map.of(
                                                        "scheme",
                                                        "MAKER_SERIAL",
                                                        "value",
                                                        "FIND ME 7"))))
                        .expect(201)
                        .id();
        workshop.drone(organisation);
        as(owner)
                .seen("\"1\"")
                .put("/drones/" + drone + "/slots/BATTERY_PRIMARY", Map.of("partId", battery))
                .expect(200);
        String label = as(owner).get("/parts/" + battery).expect(200).text("labels.0.token");
        String code = drone().text("code");
        for (String words :
                List.of(
                        code.toLowerCase(),
                        code.replace("-", ""),
                        label,
                        label.substring(0, 16),
                        "find-me-7")) {
            Answer found = as(owner).get("/drones?search=" + words).expect(200);
            assertEquals(1, found.at("items").size(), words);
            assertEquals(drone.toString(), found.text("items.0.id"), words);
        }
        assertEquals(0, as(owner).get("/drones?search=--").expect(200).at("items").size());
    }

    @Test
    void theFleetComesInPagesAndADroneOutOfUseOnlyWhenSomebodyAsksForIt() {
        for (int i = 0; i < 4; i++) workshop.drone(organisation);
        admin.sql("UPDATE drone SET status = 'RETIRED' WHERE id = ?").param(drone).update();
        Answer first = as(owner).get("/drones?limit=3").expect(200);
        Answer second = as(owner).get("/drones?limit=3&cursor=" + first.text("next")).expect(200);
        assertEquals(3, first.at("items").size());
        assertEquals(1, second.at("items").size());
        assertTrue(second.at("next").isNull());
        assertTrue(first.text("items.2.code").compareToIgnoreCase(second.text("items.0.code")) < 0);
        String code = drone().text("code");
        assertEquals(1, as(owner).get("/drones?search=" + code).expect(200).at("items").size());
    }

    @Test
    void whoIsLimitedToOtherFleetsDoesNotFindIt() {
        UUID north = fleet("NORTH");
        UUID south = fleet("SOUTH");
        admin.sql("UPDATE drone SET fleet_id = ? WHERE id = ?").params(north, drone).update();
        assertEquals("Fleet NORTH", drone().text("fleet.name"));
        Person technician = member(as(owner), "Technician of the south", "TECHNICIAN");
        as(technician).get("/drones/" + drone).expect(200);
        assertEquals(1, as(owner).get("/drones?fleet=" + north).expect(200).at("items").size());
        assertEquals(0, as(owner).get("/drones?fleet=" + south).expect(200).at("items").size());
        admin.sql(
                        "INSERT INTO membership_fleet (membership_id, fleet_id) SELECT m.id, ? FROM membership m JOIN person p ON p.id = m.person_id WHERE p.subject = ?")
                .params(south, technician.subject())
                .update();
        as(technician).get("/drones/" + drone).refused(404, "NOT_FOUND");
        assertEquals(0, as(technician).get("/drones").expect(200).at("counts.all").asInt());
    }

    private UUID fleet(String code) {
        return as(owner)
                .post("/fleets", Map.of("code", code, "name", "Fleet " + code))
                .expect(201)
                .id();
    }
}
