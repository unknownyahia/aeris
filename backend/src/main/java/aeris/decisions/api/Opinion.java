package aeris.decisions.api;

import aeris.identity.api.PersonShort;
import java.time.Instant;
import java.util.UUID;

/** A colleague sees it differently. That changes nothing, and it stays. `route` is what this person would have chosen. */
public record Opinion(
        UUID id, String opinion, Route route, PersonShort person, Instant writtenAt) {}
