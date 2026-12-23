package aeris.parts.api;

import aeris.identity.api.OrganisationShort;
import aeris.identity.api.PersonShort;
import java.time.Instant;
import java.util.UUID;

/** Another organisation may see one drone or one part, until a date. */
public record AccessGrant(
        UUID id,
        Direction direction,
        OrganisationShort partner,
        Thing drone,
        Thing part,
        boolean canAddEvidence,
        boolean canChangeParts,
        String purpose,
        Instant from,
        Instant until,
        Instant withdrawnAt,
        PersonShort by) {
    /** From the side of the reader. */
    public enum Direction {
        GIVEN,
        RECEIVED
    }

    /** @param code empty text when the reader may not see it any more */
    public record Thing(UUID id, String code) {}
}
