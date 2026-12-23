package aeris.flight.domain;

import static org.junit.jupiter.api.Assertions.*;

import aeris.flight.api.Leg;
import aeris.flight.api.Leg.Doing;
import aeris.flight.api.Leg.Motion;
import aeris.flight.api.Leg.Place;
import aeris.flight.api.Leg.Why;
import aeris.flight.domain.Autopilot.Refused;
import aeris.flight.domain.Autopilot.Sticks;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

/** What a simulated drone does with an order, and what it does without one. */
class AutopilotTest {
    private static final Instant NOW = Instant.parse("2026-12-24T08:00:00Z");
    private static final Sticks AHEAD = new Sticks(1, 0, 0, 0);
    private static final double NEW = Autopilot.drain(null);

    private static Leg flying(double charge) {
        return Autopilot.after(Autopilot.takeOff(Place.PAD, charge, NEW, NOW));
    }

    private static double seconds(Leg leg) {
        return Duration.between(leg.since(), leg.until()).toMillis() / 1000.0;
    }

    private static String refused(org.junit.jupiter.api.function.Executable order) {
        return assertThrows(Refused.class, order).getMessage();
    }

    @Test
    void itRisesToTwoMetresAndKeepsItsPlace() {
        Leg rising = Autopilot.takeOff(new Place(3, 4, 0, 90), 100, NEW, NOW);
        assertEquals(1, rising.number());
        assertEquals(Doing.RISING, rising.doing());
        Leg holding = Autopilot.after(rising);
        assertEquals(Doing.HOLDING, holding.doing());
        assertEquals(2, holding.place().height(), 0.001);
        assertEquals(3, holding.place().east());
        assertEquals(90, holding.place().heading());
        assertEquals(rising.until(), holding.since());
        assertTrue(holding.motion().none());
    }

    @Test
    void aLegCountsForThreeSecondsWhenNobodySaysMore() {
        Leg steered = Autopilot.steer(flying(100), AHEAD, NOW.plusSeconds(10));
        assertEquals(3, seconds(steered));
        assertEquals(5, steered.motion().forward());
        Leg alone = Autopilot.after(steered);
        assertEquals(Doing.HOLDING, alone.doing());
        assertEquals(Why.SILENCE, alone.why());
        assertEquals(15, alone.place().north(), 1e-9);
        // The pilot is still there and pushes on: a new leg begins where the drone is now.
        Leg again = Autopilot.steer(steered, AHEAD, steered.since().plusMillis(1500));
        assertEquals(7.5, again.place().north(), 1e-9);
        assertEquals(steered.number() + 1, again.number());
    }

    @Test
    void theSticksInTheMiddleMeanHold() {
        Leg still = Autopilot.steer(flying(100), new Sticks(0, 0, 0, 0), NOW.plusSeconds(5));
        assertEquals(Doing.HOLDING, still.doing());
        assertNull(still.why());
    }

    @Test
    void bothSticksAtOnceAreNotFaster() {
        Motion slanting =
                Autopilot.steer(flying(100), new Sticks(1, 1, 0, 0), NOW.plusSeconds(5)).motion();
        assertEquals(5, Math.hypot(slanting.forward(), slanting.sideways()), 1e-9);
        Motion gentle =
                Autopilot.steer(flying(100), new Sticks(0.5, 0, 0, 0), NOW.plusSeconds(5)).motion();
        assertEquals(2.5, gentle.forward());
    }

    @Test
    void aWornBatteryIsEmptySooner() {
        assertEquals(0.1, Autopilot.drain(null));
        assertEquals(0.1, Autopilot.drain(104.0), "more than new does not make it fly longer");
        assertEquals(0.125, Autopilot.drain(80.0), 1e-12);
        Leg asNew = Autopilot.after(Autopilot.takeOff(Place.PAD, 100, NEW, NOW));
        Leg worn = Autopilot.after(Autopilot.takeOff(Place.PAD, 100, Autopilot.drain(80.0), NOW));
        double fromTheStart =
                Duration.between(NOW, worn.until()).toMillis()
                        / (double) Duration.between(NOW, asNew.until()).toMillis();
        assertEquals(0.8, fromTheStart, 1e-4);
    }

    @Test
    void withALowBatteryItStopsAndTakesNoOrderButLanding() {
        Leg steered = Autopilot.steer(flying(20.4), AHEAD, NOW.plusSeconds(3));
        assertTrue(seconds(steered) < 3, "the battery is low before the three seconds are over");
        Leg stopped = Autopilot.after(steered);
        assertEquals(Doing.STOPPED, stopped.doing());
        assertEquals(Why.BATTERY_LOW, stopped.why());
        assertTrue(stopped.motion().none());
        Instant later = stopped.since().plusSeconds(1);
        assertTrue(refused(() -> Autopilot.steer(stopped, AHEAD, later)).contains("only land"));
        assertTrue(refused(() -> Autopilot.goOn(stopped, later)).contains("only land"));
        assertSame(stopped, Autopilot.stop(stopped, later));
        assertEquals(Doing.LANDING, Autopilot.land(stopped, later).doing());
    }

    @Test
    void beforeTheBatteryIsEmptyItLandsByItself() {
        Leg stopped = Autopilot.after(flying(20.3));
        assertEquals(100, seconds(stopped), 0.1);
        Leg landing = Autopilot.after(stopped);
        assertEquals(Doing.LANDING, landing.doing());
        assertEquals(Why.BATTERY_EMPTY, landing.why());
        // Somebody stops it on the way down. It goes on landing at once, because nothing is left.
        Leg held = Autopilot.stop(landing, landing.since().plusMillis(500));
        assertEquals(Why.BATTERY_LOW, held.why());
        assertEquals(held.since(), held.until());
        assertEquals(Doing.LANDING, Autopilot.after(held).doing());
        Leg landed = Autopilot.after(landing);
        assertEquals(Doing.LANDED, landed.doing());
        assertEquals(0, landed.place().height());
        assertEquals(0, landed.drain());
        assertNull(landed.until());
    }

    @Test
    void everybodyMayStopItAndThePilotLetsItGoOn() {
        Leg steered = Autopilot.steer(flying(100), AHEAD, NOW.plusSeconds(5));
        Leg stopped = Autopilot.stop(steered, steered.since().plusMillis(1000));
        assertEquals(Why.PILOT, stopped.why());
        assertEquals(5, stopped.place().north(), 1e-9);
        Instant later = stopped.since().plusSeconds(2);
        assertTrue(refused(() -> Autopilot.steer(stopped, AHEAD, later)).contains("stopped"));
        assertEquals(Doing.HOLDING, Autopilot.goOn(stopped, later).doing());
        Leg landing = Autopilot.land(stopped, later);
        assertSame(landing, Autopilot.land(landing, later.plusMillis(5)));
        assertTrue(refused(() -> Autopilot.steer(landing, AHEAD, later)).contains("landing"));
        Leg held = Autopilot.stop(landing, later.plusMillis(500));
        assertEquals(Why.PILOT, held.why(), "a landing can be stopped, too");
        assertTrue(held.place().height() > 1);
    }

    @Test
    void anEmptyBatteryStaysOnTheGround() {
        assertTrue(refused(() -> Autopilot.takeOff(Place.PAD, 20, NEW, NOW)).contains("more than"));
        Leg landed = Autopilot.after(Autopilot.land(flying(90), NOW.plusSeconds(4)));
        assertTrue(refused(() -> Autopilot.steer(landed, AHEAD, NOW)).contains("on the ground"));
        assertSame(landed, Autopilot.stop(landed, NOW.plusSeconds(60)));
        assertSame(landed, Autopilot.land(landed, NOW.plusSeconds(60)));
    }
}
