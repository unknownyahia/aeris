package aeris.flight.api;

import aeris.identity.api.PersonShort;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * What a simulated drone does.
 *
 * @param ours it belongs to the organisation that looks. Others do not learn who flies
 * @param now the clock of the server, because the times of the legs come from there
 * @param leg what the drone does. Empty: it has never flown
 * @param path the legs of this flight or of the last one, at most the newest {@value #LONGEST}
 * @param drain what the batteries that are in it now lose in a second in the air, in per cent
 * @param grounded why it cannot take off. Empty: it can
 */
public record FlightNow(
        UUID droneId,
        String code,
        boolean ours,
        Instant now,
        UUID flightId,
        PersonShort pilot,
        Leg leg,
        List<Leg> path,
        List<Battery> batteries,
        double drain,
        Grounded grounded) {
    /** That is more than nine minutes with a stick held in one direction. */
    public static final int LONGEST = 500;

    /** `percent` is what it still holds. Empty: nobody has measured it. */
    public record Battery(UUID id, String code, Double percent) {}

    public enum Grounded {
        REAL_DRONE,
        OUT_OF_USE,
        NO_BATTERY,
        PLACE_EMPTY
    }
}
