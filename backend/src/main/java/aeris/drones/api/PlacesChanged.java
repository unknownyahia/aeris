package aeris.drones.api;

import java.util.Set;
import java.util.UUID;

/** These parts went into one of these drones or came out of it, in the same transaction. */
public record PlacesChanged(Set<UUID> drones, Set<UUID> parts) {}
