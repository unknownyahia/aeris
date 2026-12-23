package aeris.flight.api;

import java.time.Duration;
import java.time.Instant;

/**
 * A piece of a simulated flight in which nobody changes anything: the drone keeps its place, or goes on along a line or a
 * curve. Its place at every moment follows from how the leg began. So the browser works it out by itself, sixty times a
 * second (website/src/twin/leg.ts), and a new leg travels only when the pilot does something. Both programs are tested
 * against the same legs: docs/api/legs.json.
 *
 * @param number the first leg of a flight has the number 1
 * @param why what began it. Empty: an order of the pilot
 * @param until when it ends by itself. Empty: only an order ends it
 * @param charge of the battery at the beginning, in per cent
 * @param drain how much of that goes away in a second
 */
public record Leg(
        int number,
        Doing doing,
        Why why,
        Instant since,
        Instant until,
        Place place,
        Motion motion,
        double charge,
        double drain) {
    public enum Doing {
        RISING,
        HOLDING,
        STEERED,
        STOPPED,
        LANDING,
        LANDED
    }

    public enum Why {
        /** The pilot pressed the button for stopping. */
        PILOT,
        /** Nobody steered any more, for example because the connection broke off. */
        SILENCE,
        BATTERY_LOW,
        BATTERY_EMPTY
    }

    /** Metres to the east and to the north of the pad and above it, and degrees clockwise from north. */
    public record Place(double east, double north, double height, double heading) {
        public static final Place PAD = new Place(0, 0, 0, 0);
    }

    /** Metres and degrees per second, as somebody sees them who sits in the drone. */
    public record Motion(double forward, double sideways, double up, double turn) {
        public static final Motion NONE = new Motion(0, 0, 0, 0);

        public boolean none() {
            return equals(NONE);
        }
    }

    /** The field: 50 by 50 metres around the pad, up to 12 metres high. */
    public static final double EDGE = 25;

    public static final double TOP = 12;

    /** Where the drone is at this moment. At the edge of the field it slides along, and never goes beyond. */
    public Place at(Instant moment) {
        double t = seconds(moment);
        double before = Math.toRadians(place.heading());
        double turn = Math.toRadians(motion.turn());
        double after = before + turn * t;
        // How far the nose has pointed to the east and to the north, added up over the time.
        double sine, cosine;
        if (Math.abs(turn) < 1e-9) {
            sine = Math.sin(before) * t;
            cosine = Math.cos(before) * t;
        } else {
            sine = (Math.cos(before) - Math.cos(after)) / turn;
            cosine = (Math.sin(after) - Math.sin(before)) / turn;
        }
        return new Place(
                Math.clamp(
                        place.east() + motion.forward() * sine + motion.sideways() * cosine,
                        -EDGE,
                        EDGE),
                Math.clamp(
                        place.north() + motion.forward() * cosine - motion.sideways() * sine,
                        -EDGE,
                        EDGE),
                Math.clamp(place.height() + motion.up() * t, 0, TOP),
                ((place.heading() + motion.turn() * t) % 360 + 360) % 360);
    }

    public double charge(Instant moment) {
        return Math.max(0, charge - drain * seconds(moment));
    }

    private double seconds(Instant moment) {
        Instant last = until != null && moment.isAfter(until) ? until : moment;
        return Math.max(0, Duration.between(since, last).toNanos() / 1e9);
    }

    public boolean overAt(Instant moment) {
        return until != null && !until.isAfter(moment);
    }
}
