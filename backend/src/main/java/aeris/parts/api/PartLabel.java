package aeris.parts.api;

import java.time.Instant;

/** What stands on the label of one part, for printing many at once. */
public record PartLabel(
        PartShort part, PartTypeShort type, String token, String url, Instant registeredAt) {}
