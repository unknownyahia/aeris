package aeris.flight.api;

import java.util.UUID;

/** For whoever shows a drone. Orders have an address of their own. */
public interface Flights {
    FlightNow look(UUID drone);
}
