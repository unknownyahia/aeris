package aeris.flight.api;

import aeris.identity.api.PersonShort;
import java.util.UUID;

/** A drone in the air does something else from now on, because of an order or by itself. */
public record LegBegan(UUID drone, UUID flight, PersonShort pilot, Leg leg) {}
