package aeris.views;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** All batteries at a glance. */
class PartListTest extends ApiTest {
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID model;
    private UUID bench;

    @BeforeEach
    void fiveBatteriesAndAMotor() {
        workshop = new Workshop(admin);
        owner = person("Owner of the list");
        organisation = organisation(owner, "List");
        model = workshop.model();
        bench = as(owner).post("/sources", tester()).expect(201).id();
        as(owner)
                .post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .expect(200);
    }

    private UUID battery(String code, Double capacity) {
        UUID part =
                workshop.part(
                        organisation,
                        model,
                        code + "-" + organisation.toString().substring(24),
                        Instant.parse("2025-01-01T00:00:00Z"));
        if (capacity != null)
            as(owner)
                    .post(
                            "/parts/" + part + "/evidence",
                            capacityTest(bench, Instant.now().minus(3, ChronoUnit.DAYS), capacity))
                    .expect(201);
        return part;
    }

    @Test
    void theListCountsFiltersAndFinds() {
        UUID good = battery("A-1", 38.0);
        battery("A-2", 28.0);
        battery("A-3", 20.0);
        UUID untested = battery("A-4", null);
        UUID motor = workshop.part(organisation, workshop.type("MOTOR"));
        workshop.install(good, workshop.drone(organisation), Instant.parse("2025-02-01T00:00:00Z"));

        Answer all = as(owner).get("/parts?category=BATTERY").expect(200);
        assertEquals(4, all.at("items").size());
        assertEquals("GOOD", all.text("items.0.health.word"));
        assertTrue(all.at("items.3.health").isNull());
        assertEquals(
                Map.of("all", 4, "good", 1, "worn", 1, "weak", 1, "none", 1),
                Map.of(
                        "all", all.at("counts.all").asInt(),
                        "good", all.at("counts.good").asInt(),
                        "worn", all.at("counts.worn").asInt(),
                        "weak", all.at("counts.weak").asInt(),
                        "none", all.at("counts.none").asInt()));
        assertEquals(5, as(owner).get("/parts").expect(200).at("items").size());

        Answer flying = as(owner).get("/parts?where=INSTALLED").expect(200);
        assertEquals(good.toString(), flying.text("items.0.id"));
        assertEquals(1, flying.at("counts.all").asInt(), "the counts follow the filter");
        assertEquals("BATTERY_PRIMARY", flying.text("items.0.where.drone.slot"));

        // Capitals, spaces and dashes do not matter, and the serial number works too.
        String tail = organisation.toString().substring(24);
        assertEquals(
                untested.toString(),
                as(owner).get("/parts?search=a%204%20" + tail).expect(200).text("items.0.id"));
        assertEquals(
                untested.toString(),
                as(owner).get("/parts?search=a%20%D9%A4%20" + tail).expect(200).text("items.0.id"),
                "the 4 of an Arabic keyboard");
        String serial =
                as(owner).get("/parts?category=MOTOR").expect(200).text("items.0.serialNumber");
        assertEquals(
                motor.toString(),
                as(owner)
                        .get("/parts?search=" + serial.toLowerCase().replace("-", ""))
                        .expect(200)
                        .text("items.0.id"));
        assertEquals(0, as(owner).get("/parts?search=%25").expect(200).at("items").size());
        as(owner).get("/parts?where=MOON").refused(400, "BAD_REQUEST");
    }

    @Test
    void pagesFollowEachOtherWithoutGapsOrRepeats() {
        for (int i = 0; i < 7; i++) battery("P-" + i, null);
        List<String> seen = new ArrayList<>();
        String cursor = "";
        do {
            Answer page = as(owner).get("/parts?limit=3" + cursor).expect(200);
            page.at("items").valueStream().forEach(p -> seen.add(p.path("code").asString()));
            assertEquals(7, page.at("counts.all").asInt());
            cursor = page.at("next").isNull() ? null : "&cursor=" + page.text("next");
        } while (cursor != null);
        assertEquals(7, seen.size());
        assertEquals(seen.stream().sorted().distinct().toList(), seen);
    }

    @Test
    void partTypesShowTheirFactsAndHowManyThereAre() {
        battery("T-1", null);
        battery("T-2", null);
        Answer type = as(owner).get("/part-types/" + model).expect(200);
        assertEquals("2", type.text("inUse"));
        assertEquals("41", type.text("battery.ratedCapacityAh"));
        assertEquals("UNKNOWN", type.text("battery.euBatteryClass"));
        Answer list = as(owner).get("/part-types?category=BATTERY&limit=1").expect(200);
        assertEquals(1, list.at("items").size());
        assertFalse(list.text("next").isEmpty());
        as(owner).get("/part-types/" + UUID.randomUUID()).refused(404, "NOT_FOUND");
    }
}
