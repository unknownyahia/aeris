package aeris.flight.api;

import aeris.identity.api.PersonShort;
import java.time.Instant;
import java.util.UUID;

/**
 * What a drone does from now on. It is short, because a pilot changes something ten times a second: the path so far came
 * with {@link FlightNow}.
 */
public record LegNews(Instant now, UUID flightId, PersonShort pilot, Leg leg) {}
