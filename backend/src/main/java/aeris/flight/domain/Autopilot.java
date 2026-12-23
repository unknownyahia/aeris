package aeris.flight.domain;

import aeris.flight.api.Leg;
import aeris.flight.api.Leg.Doing;
import aeris.flight.api.Leg.Motion;
import aeris.flight.api.Leg.Place;
import aeris.flight.api.Leg.Why;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

/**
 * What a simulated drone does with an order, and what it does by itself. An order can be refused, and then the drone goes
 * on as before. Three things happen without anybody: when nobody steers any more, the drone keeps its place; when the
 * battery is low, it stops and takes no order but landing; and before the battery is empty, it lands.
 */
public final class Autopilot {
    /** Below this charge the drone stops, in per cent. Whoever wants to fly on lands and charges the battery. */
    public static final double LOW = 20;

    /** Here it lands by itself. */
    public static final double EMPTY = 10;

    /** So high it goes by itself after the start, in metres. */
    static final double FIRST_HEIGHT = 2;

    /** Metres per second, and degrees per second. */
    static final double SPEED = 5, CLIMB = 1.5, SINK = 1, TURN = 60;

    /** An order to steer counts so long, in seconds. The browser repeats it while the pilot holds the key. */
    public static final double SILENCE = 3;

    /** What a new battery loses in a second while it carries the drone: it lasts for almost 17 minutes. */
    static final double DRAIN = 0.1;

    /** How far the sticks are pushed: from -1 to 1. */
    public record Sticks(double forward, double sideways, double up, double turn) {}

    /** The drone cannot do that now. The message is for the pilot. */
    public static final class Refused extends RuntimeException {
        Refused(String why) {
            super(why, null, false, false);
        }
    }

    private Autopilot() {}

    /**
     * What a battery loses in a second. One that holds 83% of what it held when it was new is empty after 83% of the time.
     *
     * @param health in per cent. Empty: nobody has measured it, so it counts as new
     */
    public static double drain(Double health) {
        return DRAIN / (health == null ? 1 : Math.clamp(health, 10, 100) / 100);
    }

    public static Leg takeOff(Place from, double charge, double drain, Instant now) {
        if (charge <= LOW)
            throw new Refused(
                    "With %.0f%% in the battery the drone stays on the ground. It needs more than %.0f%%."
                            .formatted(charge, LOW));
        Place ground = new Place(from.east(), from.north(), 0, from.heading());
        return leg(
                1,
                Doing.RISING,
                null,
                now,
                FIRST_HEIGHT / CLIMB,
                ground,
                new Motion(0, 0, CLIMB, 0),
                charge,
                drain);
    }

    public static Leg steer(Leg leg, Sticks sticks, Instant now) {
        mustTakeOrders(leg);
        // Pushing forward and sideways at once does not make it faster.
        double push = Math.max(1, Math.hypot(sticks.forward(), sticks.sideways()));
        Motion motion =
                new Motion(
                        sticks.forward() / push * SPEED,
                        sticks.sideways() / push * SPEED,
                        sticks.up() * CLIMB,
                        sticks.turn() * TURN);
        if (motion.none()) return hold(leg, now);
        return next(leg, Doing.STEERED, null, now, SILENCE, motion);
    }

    public static Leg hold(Leg leg, Instant now) {
        mustTakeOrders(leg);
        return next(leg, Doing.HOLDING, null, now, Double.POSITIVE_INFINITY, Motion.NONE);
    }

    /** Everybody may stop a drone at every moment. */
    public static Leg stop(Leg leg, Instant now) {
        if (leg.doing() == Doing.LANDED || leg.doing() == Doing.STOPPED) return leg;
        // Whoever stops a drone that lands because of its battery cannot fly on with it after that.
        Why why = reached(leg.charge(now), LOW) ? Why.BATTERY_LOW : Why.PILOT;
        return next(leg, Doing.STOPPED, why, now, Double.POSITIVE_INFINITY, Motion.NONE);
    }

    /** After a stop, the pilot says that everything is fine again. */
    public static Leg goOn(Leg leg, Instant now) {
        if (leg.doing() != Doing.STOPPED) return leg;
        if (leg.why() != Why.PILOT)
            throw new Refused("The battery is almost empty, so the drone can only land.");
        return next(leg, Doing.HOLDING, null, now, Double.POSITIVE_INFINITY, Motion.NONE);
    }

    public static Leg land(Leg leg, Instant now) {
        if (leg.doing() == Doing.LANDED || leg.doing() == Doing.LANDING) return leg;
        return landing(leg, null, now);
    }

    /** What the drone does when a leg has ended by itself. */
    public static Leg after(Leg leg) {
        Instant now = leg.until();
        double charge = leg.charge(now);
        Place place = leg.at(now);
        if (leg.doing() == Doing.LANDING)
            return new Leg(
                    leg.number() + 1,
                    Doing.LANDED,
                    leg.why(),
                    now,
                    null,
                    new Place(place.east(), place.north(), 0, place.heading()),
                    Motion.NONE,
                    charge,
                    0);
        if (reached(charge, EMPTY)) return landing(leg, Why.BATTERY_EMPTY, now);
        if (reached(charge, LOW))
            return next(
                    leg,
                    Doing.STOPPED,
                    Why.BATTERY_LOW,
                    now,
                    Double.POSITIVE_INFINITY,
                    Motion.NONE);
        Why why = leg.doing() == Doing.STEERED ? Why.SILENCE : null;
        return next(leg, Doing.HOLDING, why, now, Double.POSITIVE_INFINITY, Motion.NONE);
    }

    private static void mustTakeOrders(Leg leg) {
        switch (leg.doing()) {
            case LANDED -> throw new Refused("The drone is on the ground.");
            case LANDING -> throw new Refused("The drone is landing.");
            case STOPPED ->
                    throw new Refused(
                            leg.why() == Why.PILOT
                                    ? "The drone was stopped. Let it go on first."
                                    : "The battery is almost empty, so the drone can only land.");
            default -> {}
        }
    }

    private static Leg landing(Leg leg, Why why, Instant now) {
        double height = leg.at(now).height();
        return leg(
                leg.number() + 1,
                Doing.LANDING,
                why,
                now,
                Math.max(height / SINK, 0.001),
                leg.at(now),
                new Motion(0, 0, -SINK, 0),
                leg.charge(now),
                leg.drain());
    }

    /** Ends after `seconds`, or as soon as the battery reaches the next limit. */
    private static Leg next(
            Leg leg, Doing doing, Why why, Instant now, double seconds, Motion motion) {
        double charge = leg.charge(now);
        double limit = charge > LOW && !reached(charge, LOW) ? LOW : EMPTY;
        double left = Math.max(0, charge - limit) / leg.drain();
        return leg(
                leg.number() + 1,
                doing,
                why,
                now,
                Math.min(seconds, left),
                leg.at(now),
                motion,
                charge,
                leg.drain());
    }

    /** A leg ends at a whole thousandth of a second, so it can end a hair above the limit. */
    private static boolean reached(double charge, double limit) {
        return charge <= limit + 1e-3;
    }

    private static Leg leg(
            int number,
            Doing doing,
            Why why,
            Instant now,
            double seconds,
            Place place,
            Motion motion,
            double charge,
            double drain) {
        return new Leg(
                number,
                doing,
                why,
                now,
                now.plus(Math.round(seconds * 1000), ChronoUnit.MILLIS),
                place,
                motion,
                charge,
                drain);
    }
}
