package aeris.flight;

import static org.junit.jupiter.api.Assertions.*;

import aeris.flight.application.FlightService;
import aeris.identity.api.ActorScope;
import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Predicate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

/** A simulated drone, flown over the web. The clock is the real one, so these flights are short. */
class FlightApiTest extends ApiTest {
    @Autowired private FlightService flights;
    @Autowired private ActorScope scope;
    private Workshop shop;
    private Person owner;
    private Person pilot;
    private UUID organisation;
    private UUID drone;
    private UUID battery;

    @BeforeEach
    void aCompleteDroneOfADemoOrganisation() {
        shop = new Workshop(admin);
        owner = person("Olga Owner");
        organisation = organisation(owner, "Flights");
        pilot = member(as(owner), "Pia Pilot", "TECHNICIAN");
        demo(true);
        drone = shop.drone(organisation);
        Instant since = Instant.now().minus(30, ChronoUnit.DAYS);
        battery = shop.part(organisation, shop.model());
        shop.install(battery, drone, since);
        UUID motor = shop.type("MOTOR");
        for (int n = 1; n <= 4; n++)
            shop.install(shop.part(organisation, motor), drone, "MOTOR-0" + n, since);
    }

    private void demo(boolean madeUp) {
        admin.sql("UPDATE organisation SET demo = ? WHERE id = ?")
                .params(madeUp, organisation)
                .update();
    }

    private String flight() {
        return "/drones/" + drone + "/flight";
    }

    private Call order(Person who, String order, Object... more) {
        Map<String, Object> body = new HashMap<>(Map.of("order", order));
        for (int i = 0; i < more.length; i += 2) body.put(more[i].toString(), more[i + 1]);
        return as(who).post(flight() + "/orders", body);
    }

    private Answer look() {
        return as(owner).get(flight()).expect(200);
    }

    private Answer waitFor(Predicate<Answer> what) {
        Instant end = Instant.now().plus(Duration.ofSeconds(10));
        for (; ; ) {
            Answer now = look();
            if (what.test(now)) return now;
            assertTrue(Instant.now().isBefore(end), now.raw().body());
            try {
                Thread.sleep(50);
            } catch (InterruptedException stopped) {
                throw new IllegalStateException(stopped);
            }
        }
    }

    private static Predicate<Answer> does(String what) {
        return answer -> answer.text("leg.doing").equals(what);
    }

    @Test
    void aFlightFromTheStartToTheLineAtTheBattery() {
        Answer ground = look();
        assertTrue(ground.at("leg").isNull() && ground.at("grounded").isNull());
        assertEquals(battery.toString(), ground.text("batteries.0.id"));
        assertTrue(ground.at("batteries.0.percent").isNull(), "nobody has tested it");

        Answer rising = order(pilot, "TAKE_OFF", "charge", 60).expect(200);
        assertEquals("RISING", rising.text("leg.doing"));
        assertEquals(60, rising.at("leg.charge").asDouble());
        assertEquals("Pia Pilot", rising.text("pilot.name"));
        waitFor(does("HOLDING"));

        Answer ahead = order(pilot, "STEER", "forward", 1, "turn", -0.5).expect(200);
        assertEquals(5, ahead.at("leg.motion.forward").asDouble());
        assertEquals(-30, ahead.at("leg.motion.turn").asDouble());
        assertEquals(3, ahead.at("leg.number").asInt());
        assertTrue(ahead.at("path").isMissingNode(), "ten times a second, only what is new");
        assertEquals(3, look().at("path").size());

        order(owner, "STEER", "forward", 1).refused(409, "DRONE_CANNOT");
        assertEquals("STOPPED", order(owner, "STOP").expect(200).text("leg.doing"));
        order(pilot, "STEER", "forward", 1).refused(409, "DRONE_CANNOT");
        assertEquals("HOLDING", order(pilot, "GO_ON").expect(200).text("leg.doing"));
        order(owner, "LAND").expect(200);
        Answer landed = waitFor(does("LANDED"));
        assertEquals(0, landed.at("leg.place.height").asDouble());
        assertTrue(landed.at("leg.charge").asDouble() < 60);

        String tests = "/parts/" + battery + "/evidence";
        Instant end = Instant.now().plusSeconds(5);
        while (as(owner).get(tests).expect(200).at("items").isEmpty()
                && Instant.now().isBefore(end)) Thread.onSpinWait();
        Answer line = as(owner).get(tests).expect(200);
        assertEquals(1, line.at("items").size());
        assertEquals("FLIGHT_SUMMARY", line.text("items.0.kind"));
        assertEquals("SIMULATED", line.text("items.0.basis"));
        assertEquals("Pia Pilot", line.text("items.0.person.name"));
        assertTrue(
                as(owner)
                        .get("/parts/" + battery + "/history")
                        .expect(200)
                        .text("items.0.text")
                        .startsWith("Simulated flight of less than a minute"));

        Answer again = order(owner, "TAKE_OFF").expect(200);
        assertEquals(1, look().at("path").size(), "a new flight begins with a path of its own");
        assertEquals(
                landed.at("leg.place.north").asDouble(), again.at("leg.place.north").asDouble());
    }

    @Test
    void twoPeopleWhoStartItTogetherGetOneFlight() {
        Answer first = order(pilot, "TAKE_OFF").expect(200);
        Answer second = order(owner, "TAKE_OFF", "charge", 30).expect(200);
        assertEquals(first.text("flightId"), second.text("flightId"));
        assertEquals("Pia Pilot", second.text("pilot.name"));
        assertEquals(100, second.at("leg.charge").asDouble());
    }

    @Test
    void aFlightGoesOnWhenTheComputerHasPutItsClockBack() {
        Instant over = Instant.parse(order(pilot, "TAKE_OFF").expect(200).text("leg.until"));
        assertEquals("RISING", look().text("leg.doing"));
        assertTrue(Instant.now().isBefore(over), "by the clock, this moment is still to come");
        scope.asOwnerOf(drone, () -> flights.goOn(drone, over));
        assertEquals("HOLDING", look().text("leg.doing"));
    }

    @Test
    void whatIsMissingKeepsItOnTheGround() {
        order(pilot, "LAND").refused(409, "DRONE_CANNOT");
        order(pilot, "TAKE_OFF", "charge", 15).refused(409, "DRONE_CANNOT");
        demo(false);
        assertEquals("REAL_DRONE", look().text("grounded"));
        order(pilot, "TAKE_OFF").refused(409, "DRONE_CANNOT");
        demo(true);
        admin.sql(
                        "UPDATE component_installation SET valid_to = now(), removed_lifecycle_version = 2 WHERE drone_id = ? AND slot_code = 'MOTOR-03'")
                .param(drone)
                .update();
        assertEquals("PLACE_EMPTY", look().text("grounded"));
        order(pilot, "TAKE_OFF").refused(409, "DRONE_CANNOT");
        shop.drone(organisation);
        admin.sql(
                        "UPDATE component_installation SET valid_to = now(), removed_lifecycle_version = 2 WHERE drone_id = ? AND valid_to IS NULL")
                .param(drone)
                .update();
        assertEquals("NO_BATTERY", look().text("grounded"));
        order(pilot, "TAKE_OFF").refused(409, "DRONE_CANNOT");
    }

    @Test
    void nobodyTakesTheBatteryOutWhileItFlies() {
        order(pilot, "TAKE_OFF").expect(200);
        String seen = as(owner).get("/drones/" + drone).expect(200).version();
        Map<String, Object> nothing = new HashMap<>();
        nothing.put("partId", null);
        as(owner)
                .seen(seen)
                .put("/drones/" + drone + "/slots/BATTERY_PRIMARY", nothing)
                .refused(409, "DRONE_CANNOT");
        as(owner)
                .seen(seen)
                .put(
                        "/drones/" + drone + "/use",
                        Map.of("inUse", false, "takeOut", true, "reason", "Broken"))
                .refused(409, "DRONE_CANNOT");
        as(owner)
                .post(
                        "/drones/" + drone + "/maintenance",
                        Map.of("kind", "CLEANING", "what", "Washed in the air"))
                .refused(409, "DRONE_CANNOT");
    }

    @Test
    void aWornBatteryCarriesItForAShorterTime() {
        assertEquals(0.1, look().at("drain").asDouble(), "the pilot knows it before the start");
        Answer fresh = order(pilot, "TAKE_OFF").expect(200);
        assertEquals(0.1, fresh.at("leg.drain").asDouble());
        order(pilot, "LAND").expect(200);
        waitFor(does("LANDED"));
        as(owner)
                .post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "An expert", "reviewedOn", "2026-12-01"))
                .expect(200);
        UUID source = as(owner).post("/sources", Workshop.tester()).expect(201).id();
        as(owner)
                .post(
                        "/parts/" + battery + "/evidence",
                        Workshop.capacityTest(source, Instant.now().minusSeconds(60), 32.8))
                .expect(201);
        waitFor(answer -> !answer.at("batteries.0.percent").isNull());
        assertEquals(80, look().at("batteries.0.percent").asDouble(), 0.01);
        assertEquals(0.125, look().at("drain").asDouble(), 1e-4);
        assertEquals(
                0.125,
                order(pilot, "TAKE_OFF").expect(200).at("leg.drain").asDouble(),
                1e-4,
                "with 80% of its capacity, it is empty after 80% of the time");
    }

    @Test
    void aFlightThatNobodyWatchedAnyMoreEndsByItself() {
        order(pilot, "TAKE_OFF", "charge", 20.2).expect(200);
        Answer stopped = waitFor(does("STOPPED"));
        assertEquals("BATTERY_LOW", stopped.text("leg.why"));
        // A hundred seconds later it lands. AERIS was switched off in between, and finds it like
        // this.
        admin.sql(
                        "UPDATE simulated_leg SET since = since - interval '200 seconds', until = until - interval '200 seconds' WHERE flight_id = ?")
                .param(UUID.fromString(stopped.text("flightId")))
                .update();
        admin.sql(
                        "UPDATE simulated_flight SET took_off_at = took_off_at - interval '200 seconds' WHERE drone_id = ?")
                .param(drone)
                .update();
        assertEquals("LANDED", order(owner, "STOP").expect(200).text("leg.doing"));
        List<String> all =
                look().at("path").valueStream().map(l -> l.path("doing").asString()).toList();
        assertEquals(List.of("RISING", "HOLDING", "STOPPED", "LANDING", "LANDED"), all);
    }
}
