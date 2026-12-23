package aeris.drones;

import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Somebody looks at a drone, cleans it or repairs it, and its history knows. */
class MaintenanceApiTest extends ApiTest {
    private Workshop shop;
    private Person owner;
    private Person technician;
    private UUID organisation;
    private UUID drone;

    @BeforeEach
    void aWorkshop() {
        shop = new Workshop(admin);
        owner = person("Olga Owner");
        organisation = organisation(owner, "Maintenance");
        technician = member(as(owner), "Tariq Technician", "TECHNICIAN");
        drone = shop.drone(organisation);
    }

    private static Map<String, Object> work(String kind, String what, Object... more) {
        Map<String, Object> body = new HashMap<>(Map.of("kind", kind, "what", what));
        for (int i = 0; i < more.length; i += 2) body.put(more[i].toString(), more[i + 1]);
        return body;
    }

    private Call write(Person person, Map<String, Object> body) {
        return as(person).post("/drones/" + drone + "/maintenance", body);
    }

    private Answer history(String of) {
        return as(owner).get(of + "/history").expect(200);
    }

    @Test
    void theHistorySaysWhatWasDoneAndByWhom() {
        Instant yesterday = Instant.now().minus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        Answer done =
                write(
                                technician,
                                work(
                                        "INSPECTION",
                                        "  Propellers checked: no cracks ",
                                        "at",
                                        yesterday.toString()))
                        .expect(201);
        assertEquals(yesterday, Instant.parse(done.text("at")));
        assertEquals("\"2\"", done.version());
        Answer history = history("/drones/" + drone);
        assertEquals("Propellers checked: no cracks", history.text("items.0.text"));
        assertEquals("Tariq Technician", history.text("items.0.person.name"));
        assertEquals(yesterday, Instant.parse(history.text("items.0.at")));
        assertEquals(done.id(), UUID.fromString(history.text("items.0.id")));
        assertTrue(
                as(owner)
                        .get("/drones/" + drone + "/integrity")
                        .expect(200)
                        .at("intact")
                        .asBoolean());
    }

    @Test
    void theSameRequestTwiceIsWrittenDownOnce() {
        var caller = as(technician).with("Idempotency-Key", UUID.randomUUID().toString());
        String path = "/drones/" + drone + "/maintenance";
        UUID first = caller.post(path, work("CLEANING", "Washed")).expect(201).id();
        assertEquals(first, caller.post(path, work("CLEANING", "Washed")).expect(201).id());
        assertEquals(1, history("/drones/" + drone).at("items").size());
        caller.post(path, work("CLEANING", "Washed again")).refused(409, "IDEMPOTENCY_CONFLICT");
    }

    @Test
    void workOnAPartNeedsAPartInThatPlace() {
        String slot = "BATTERY_PRIMARY";
        write(technician, work("REPAIR", "New plug", "slot", slot))
                .refused(409, "PART_NOT_AVAILABLE");
        write(technician, work("REPAIR", "New plug", "slot", "ENGINE_9")).refused(404, "NOT_FOUND");
        UUID battery = shop.part(organisation, shop.model());
        Instant since = Instant.now().minus(3, ChronoUnit.DAYS);
        shop.install(battery, drone, since);
        write(
                        technician,
                        work(
                                "REPAIR",
                                "New plug",
                                "slot",
                                slot,
                                "at",
                                since.minusSeconds(60).toString()))
                .refused(422, "OUT_OF_RANGE");
        write(technician, work("REPAIR", "New plug", "slot", slot)).expect(201);
        assertEquals("New plug", history("/drones/" + drone).text("items.0.text"));
    }

    @Test
    void theTimeHasToBePossible() {
        write(
                        technician,
                        work(
                                "OTHER",
                                "Too early",
                                "at",
                                Instant.now().plus(1, ChronoUnit.HOURS).toString()))
                .refused(422, "FUTURE_OBSERVATION");
        write(technician, work("OTHER", "Not yours yet", "at", "2024-12-31T00:00:00Z"))
                .refused(422, "OUT_OF_RANGE");
        write(technician, work("OTHER", "  ")).refused(400, "BAD_REQUEST");
        assertEquals(0, history("/drones/" + drone).at("items").size());
    }

    @Test
    void nobodyWorksOnADroneThatIsOutOfUse() {
        String seen = as(owner).get("/drones/" + drone).expect(200).version();
        as(owner)
                .seen(seen)
                .put("/drones/" + drone + "/use", Map.of("inUse", false, "reason", "Broken"))
                .expect(200);
        write(technician, work("REPAIR", "Too late")).refused(409, "PART_NOT_AVAILABLE");
    }
}
