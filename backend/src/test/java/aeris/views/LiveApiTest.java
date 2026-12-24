package aeris.views;

import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Whoever has the page of a drone open learns at once what somebody else does to it. */
class LiveApiTest extends ApiTest {
    private Workshop shop;
    private Person owner;
    private Person technician;
    private UUID organisation;
    private UUID drone;
    private UUID model;

    @BeforeEach
    void aCompleteDrone() {
        shop = new Workshop(admin);
        owner = person("Olga Owner");
        organisation = organisation(owner, "Live");
        technician = member(as(owner), "Tariq Technician", "TECHNICIAN");
        drone = shop.drone(organisation);
        model = shop.model();
        Instant since = Instant.now().minus(30, ChronoUnit.DAYS);
        shop.install(shop.part(organisation, model), drone, since);
        UUID motor = shop.type("MOTOR");
        for (int n = 1; n <= 4; n++)
            shop.install(shop.part(organisation, motor), drone, "MOTOR-0" + n, since);
    }

    private String address() {
        return "/drones/" + drone + "/live";
    }

    @Test
    void aSwapAndATestOfSomebodyElseAreTold() throws Exception {
        UUID next = shop.part(organisation, model);
        UUID source = as(owner).post("/sources", Workshop.tester()).expect(201).id();
        String seen = as(owner).get("/drones/" + drone).expect(200).version();
        try (Line line = as(owner).listen(address())) {
            assertEquals("flight", line.next().name());
            Map<String, Object> content = new HashMap<>();
            content.put("partId", next);
            as(technician)
                    .seen(seen)
                    .put("/drones/" + drone + "/slots/BATTERY_PRIMARY", content)
                    .expect(200);
            assertEquals("changed", line.next().name());
            as(technician)
                    .post(
                            "/parts/" + next + "/evidence",
                            Workshop.capacityTest(source, Instant.now().minusSeconds(60), 34))
                    .expect(201);
            assertEquals("changed", line.next().name());
            // A battery on the shelf is not in this drone.
            as(technician)
                    .post(
                            "/parts/" + shop.part(organisation, model) + "/evidence",
                            Workshop.capacityTest(source, Instant.now().minusSeconds(60), 34))
                    .expect(201);
            assertEquals("here", line.next().name(), "nothing new, and the line says so");
            assertNull(line.next(), "after a while the line ends, and the browser asks again");
        }
    }

    @Test
    void eachLegOfAFlightIsToldAsItBegins() throws Exception {
        admin.sql("UPDATE organisation SET demo = true WHERE id = ?").param(organisation).update();
        try (Line line = as(owner).listen(address())) {
            assertTrue(line.next().data().path("leg").isNull());
            as(technician)
                    .post("/drones/" + drone + "/flight/orders", Map.of("order", "TAKE_OFF"))
                    .expect(200);
            Heard began = line.next();
            assertEquals("leg", began.name());
            assertEquals("RISING", began.data().path("leg").path("doing").asString());
            assertEquals("Tariq Technician", began.data().path("pilot").path("name").asString());
            Heard then = line.next();
            assertEquals("HOLDING", then.data().path("leg").path("doing").asString());
            assertEquals(2, then.data().path("leg").path("number").asInt());
        }
    }

    @Test
    void everyLineSaysItsLastWordOnce() throws Exception {
        List<Line> lines = new ArrayList<>();
        try {
            for (int i = 0; i < 20; i++) lines.add(as(owner).listen(address()));
            for (Line line : lines) {
                assertEquals("flight", line.next().name());
                assertEquals("here", line.next().name());
                assertNull(line.next(), "and then it ends");
            }
        } finally {
            for (Line line : lines) line.close();
        }
    }

    @Test
    void nobodyTakesAllTheLines() throws Exception {
        List<Line> lines = new ArrayList<>();
        try {
            for (int i = 0; i < 20; i++) lines.add(as(owner).listen(address()));
            as(owner).get(address()).refused(429, "TOO_MANY_REQUESTS");
            try (Line other = as(technician).listen(address())) {
                assertEquals("flight", other.next().name());
            }
        } finally {
            for (Line line : lines) line.close();
        }
    }

    @Test
    void strangersHearNothing() {
        Person stranger = person("Stranger");
        organisation(stranger, "Others");
        as(stranger).get(address()).refused(404, "NOT_FOUND");
        as(null).get(address()).refused(401, "SIGN_IN_REQUIRED");
    }
}
