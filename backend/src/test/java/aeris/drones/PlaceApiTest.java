package aeris.drones;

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
import java.util.concurrent.Executors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Batteries go into drones, are swapped and come out, and the record follows what really happened. */
class PlaceApiTest extends ApiTest {
    private Workshop shop;
    private Person owner;
    private Person technician;
    private UUID organisation;
    private UUID drone;
    private UUID model;

    @BeforeEach
    void aWorkshop() {
        shop = new Workshop(admin);
        owner = person("Olga Owner");
        organisation = organisation(owner, "Places");
        technician = member(as(owner), "Tariq Technician", "TECHNICIAN");
        drone = shop.drone(organisation);
        model = shop.model();
    }

    private String place(UUID where) {
        return "/drones/" + where + "/slots/BATTERY_PRIMARY";
    }

    private static Map<String, Object> content(UUID part, Object... more) {
        Map<String, Object> body = new HashMap<>();
        body.put("partId", part);
        for (int i = 0; i < more.length; i += 2) body.put(more[i].toString(), more[i + 1]);
        return body;
    }

    private String seen(UUID where) {
        return as(owner).get("/drones/" + where).expect(200).version();
    }

    /** With the version of this moment, as somebody does who has just opened the page. */
    private Call fill(Person person, UUID where, Map<String, Object> body) {
        return as(person).seen(seen(where)).put(place(where), body);
    }

    private String in(UUID where) {
        return in(where, "BATTERY_PRIMARY");
    }

    private String in(UUID where, String slot) {
        return as(owner)
                .get("/drones/" + where)
                .expect(200)
                .at("slots")
                .valueStream()
                .filter(s -> s.path("code").asString().equals(slot))
                .findFirst()
                .orElseThrow()
                .path("part")
                .path("id")
                .asString(null);
    }

    private String text(UUID part, String address) {
        return as(owner).get("/parts/" + part + address).expect(200).raw().body();
    }

    @Test
    void oneQuestionPutsInSwapsAndTakesOut() {
        UUID first = shop.part(organisation, model);
        UUID second = shop.part(organisation, model);

        Answer in = fill(technician, drone, content(first)).expect(200);
        assertEquals(first.toString(), in.text("in.id"));
        assertTrue(in.at("out").isNull() && in.at("cameFrom").isNull());
        assertEquals(first.toString(), in(drone));

        Answer swapped =
                fill(technician, drone, content(second, "reason", "The first one got warm"))
                        .expect(200);
        assertEquals(first.toString(), swapped.text("out.id"));
        assertEquals(second.toString(), swapped.text("in.id"));
        assertEquals(
                "\"" + swapped.at("version").asLong() + "\"",
                seen(drone),
                "the next change can follow at once");
        assertTrue(text(first, "").contains("\"IN_STOCK\""), "the old one lies on the shelf");
        assertTrue(text(first, "/history").contains("The first one got warm"));

        // The simulated drone needs its battery at any time. A real one stands in the workshop
        // without one.
        Answer out = fill(technician, drone, content(null)).expect(200);
        assertEquals(second.toString(), out.text("out.id"));
        assertTrue(out.at("in").isNull());
        assertNull(in(drone));
        fill(technician, drone, content(null)).refused(409, "PART_NOT_AVAILABLE");
        for (String whose : List.of("/parts/" + first, "/parts/" + second, "/drones/" + drone))
            assertTrue(
                    as(owner).get(whose + "/integrity").expect(200).at("intact").asBoolean(),
                    whose);
    }

    @Test
    void theSameTapTwiceSwapsOnce() {
        UUID battery = shop.part(organisation, model);
        String version = seen(drone);
        String key = UUID.randomUUID().toString();
        Answer first =
                as(technician)
                        .seen(version)
                        .with("Idempotency-Key", key)
                        .put(place(drone), content(battery))
                        .expect(200);
        Answer again =
                as(technician)
                        .seen(version)
                        .with("Idempotency-Key", key)
                        .put(place(drone), content(battery))
                        .expect(200);
        assertEquals(first.raw().body(), again.raw().body());
        assertEquals("\"" + first.at("version").asLong() + "\"", seen(drone));
    }

    @Test
    void whoeverIsSlowerLearnsWhatChanged() {
        String version = seen(drone);
        UUID mine = shop.part(organisation, model);
        fill(owner, drone, content(shop.part(organisation, model))).expect(200);
        Answer late =
                as(technician)
                        .seen(version)
                        .put(place(drone), content(mine))
                        .refused(412, "VERSION_CHANGED");
        assertEquals(seen(drone), "\"" + late.at("currentVersion").asLong() + "\"");
        assertTrue(text(mine, "").contains("\"IN_STOCK\""));
    }

    @Test
    void ofTwoAtTheSameMomentOneWins() throws Exception {
        String version = seen(drone);
        List<UUID> batteries =
                List.of(shop.part(organisation, model), shop.part(organisation, model));
        List<Integer> answers = new ArrayList<>();
        try (var people = Executors.newFixedThreadPool(2)) {
            for (var answer :
                    people.invokeAll(
                            batteries.stream()
                                    .<java.util.concurrent.Callable<Integer>>map(b ->
                                            () ->
                                                    as(technician)
                                                            .seen(version)
                                                            .put(place(drone), content(b))
                                                            .answer()
                                                            .status())
                                    .toList())) answers.add(answer.get());
        }
        assertEquals(List.of(200, 412), answers.stream().sorted().toList());
    }

    /** People move batteries from drone to drone without stopping at the shelf. */
    @Test
    void aBatteryThatIsStillInAnotherDroneComesOutThereInTheSameMoment() {
        UUID other = shop.drone(organisation);
        UUID moving = shop.part(organisation, model);
        UUID old = shop.part(organisation, model);
        fill(technician, other, content(moving)).expect(200);
        fill(technician, drone, content(old)).expect(200);

        Answer no = fill(technician, drone, content(moving)).refused(409, "PART_IS_INSTALLED");
        String code = as(owner).get("/drones/" + other).expect(200).text("code");
        assertTrue(no.text("detail").contains("still in " + code), no.text("detail"));
        assertEquals(old.toString(), in(drone), "nothing happened");

        Answer moved = fill(technician, drone, content(moving, "takeFrom", other)).expect(200);
        assertEquals(code, moved.text("cameFrom.code"));
        assertEquals(old.toString(), moved.text("out.id"));
        assertEquals(moving.toString(), in(drone));
        assertNull(in(other));
        assertEquals(
                1,
                admin.sql(
                                "SELECT count(*) FROM component_installation a JOIN component_installation b ON b.component_instance_id = a.component_instance_id AND b.valid_from = a.valid_to WHERE a.component_instance_id = ? AND a.drone_id = ?")
                        .params(moving, other)
                        .query(Integer.class)
                        .single(),
                "it went in at the moment when it came out");
        String history = text(moving, "/history");
        assertTrue(history.contains("Taken out of " + code), history);

        // Somebody else was faster and has put it on the shelf already. Then it just goes in.
        fill(technician, drone, content(null)).expect(200);
        Answer free = fill(technician, drone, content(moving, "takeFrom", other)).expect(200);
        assertTrue(free.at("cameFrom").isNull());
    }

    @Test
    void aMotorChangesItsPlaceInsideTheSameDrone() {
        UUID motor = shop.part(organisation, shop.type("MOTOR"));
        String[] motors = {"MOTOR-01", "MOTOR-02"};
        String base = "/drones/" + drone + "/slots/";
        as(technician).seen(seen(drone)).put(base + motors[0], content(motor)).expect(200);
        as(technician)
                .seen(seen(drone))
                .put(base + motors[1], content(motor))
                .refused(409, "PART_IS_INSTALLED");
        as(technician)
                .seen(seen(drone))
                .put(base + motors[1], content(motor, "takeFrom", drone))
                .expect(200);
        assertNull(in(drone, motors[0]));
        assertEquals(motor.toString(), in(drone, motors[1]));
        as(technician)
                .seen(seen(drone))
                .put(base + motors[1], content(motor))
                .refused(409, "PART_IS_INSTALLED");
    }

    /** No signal in the field: the swap is written down later, with the time when it happened. */
    @Test
    void aSwapThatIsWrittenDownLaterKeepsItsTime() {
        Instant then = Instant.now().minus(20, ChronoUnit.MINUTES).truncatedTo(ChronoUnit.SECONDS);
        UUID battery = shop.part(organisation, model);
        Answer late = fill(technician, drone, content(battery, "at", then)).expect(200);
        assertEquals(then, Instant.parse(late.text("at")));
        var written =
                admin.sql(
                                "SELECT effective_at, recorded_at > effective_at + interval '19 minutes' AS later FROM lifecycle_event WHERE id = ?")
                        .param(UUID.fromString(late.text("id")))
                        .query()
                        .singleRow();
        assertEquals(true, written.get("later"), "and AERIS knows when it was written down");

        UUID next = shop.part(organisation, model);
        fill(technician, drone, content(next, "at", then)).refused(422, "OUT_OF_RANGE");
        fill(technician, drone, content(next, "at", Instant.now().plusSeconds(600)))
                .refused(422, "FUTURE_OBSERVATION");
        // The clock of a phone is half a minute ahead. That is now.
        fill(technician, drone, content(next, "at", Instant.now().plusSeconds(30))).expect(200);
    }

    @Test
    void aBatteryThatShallBeRecycledDoesNotFlyAgain() {
        UUID battery = shop.part(organisation, model);
        Map<String, Object> decision =
                Map.of("route", "RECYCLE", "reason", "It has a dent", "others", List.of());
        as(owner).post("/parts/" + battery + "/decisions", decision).expect(201);
        Answer no = fill(technician, drone, content(battery)).refused(409, "PART_NOT_AVAILABLE");
        assertTrue(no.text("detail").contains("shall be recycled"), no.text("detail"));
        as(owner)
                .post(
                        "/parts/" + battery + "/decisions",
                        Map.of("route", "KEEP", "reason", "Only the paint", "others", List.of()))
                .expect(201);
        fill(technician, drone, content(battery)).expect(200);
    }

    @Test
    void onlyWhatFitsAndIsHereGoesIn() {
        UUID motor = shop.part(organisation, shop.type("MOTOR"));
        fill(technician, drone, content(motor)).refused(422, "WRONG_PART_CATEGORY");
        fill(technician, drone, content(UUID.randomUUID())).refused(404, "NOT_FOUND");
        UUID battery = shop.part(organisation, model);
        as(technician)
                .seen(seen(drone))
                .put("/drones/" + drone + "/slots/ROOF", content(battery))
                .refused(404, "NOT_FOUND");
        admin.sql(
                        "UPDATE component_instance SET status = 'RETIRED', retired_at = now() WHERE id = ?")
                .param(battery)
                .update();
        fill(technician, drone, content(battery)).refused(409, "PART_NOT_AVAILABLE");
        // Whoever forgets to say what goes in does not take anything out.
        as(technician).seen(seen(drone)).put(place(drone), Map.of()).refused(400, "BAD_REQUEST");
        as(technician).put(place(drone), content(null)).refused(428, "VERSION_REQUIRED");
    }

    /** Whoever may look at a battery cannot take it into an own drone. The owner could not sell it any more. */
    @Test
    void aGuestPutsNobodysBatteryIntoAnOwnDrone() {
        Person guest = person("Gina Guest");
        UUID garage = organisation(guest, "Garage");
        UUID battery = shop.part(organisation, model);
        shop.share(battery, organisation, garage, true);
        UUID own = shop.drone(garage);
        as(guest).get("/parts/" + battery).expect(200);
        as(guest)
                .seen("\"1\"")
                .put(place(own), content(battery))
                .refused(403, "PERMISSION_MISSING");
        as(guest).seen("\"1\"").put(place(drone), content(null)).refused(404, "NOT_FOUND");
        // With the shop, it is not here.
        as(owner)
                .seen(as(owner).get("/parts/" + battery).expect(200).version())
                .post(
                        "/parts/" + battery + "/transfer",
                        Map.of("newHolderId", garage, "reason", "Please repair it"))
                .expect(204);
        Answer away = fill(technician, drone, content(battery)).refused(409, "PART_NOT_AVAILABLE");
        assertTrue(away.text("detail").contains("is with Garage"), away.text("detail"));
        as(guest).seen("\"1\"").put(place(own), content(battery)).expect(200);
    }

    @Test
    void onlyWhoMayChangePartsDoesIt() {
        UUID battery = shop.part(organisation, model);
        for (String role : List.of("AUDITOR", "ASSESSOR"))
            fill(member(as(owner), "A " + role, role), drone, content(battery))
                    .refused(403, "PERMISSION_MISSING");
    }

    @Test
    void aBatteryThatFliesForTheFirstTimeAsksForItsTest() {
        UUID battery = shop.part(organisation, model);
        fill(technician, drone, content(battery)).expect(200);
        String toDo = as(owner).get("/work-items?kind=TEST_DUE").expect(200).raw().body();
        assertTrue(toDo.contains(battery.toString()), "at once, and not after an hour");
    }
}
