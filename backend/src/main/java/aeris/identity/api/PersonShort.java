package aeris.identity.api;

import java.util.UUID;

/** A person, as it stands next to other things. */
public record PersonShort(UUID id, String name) {}
