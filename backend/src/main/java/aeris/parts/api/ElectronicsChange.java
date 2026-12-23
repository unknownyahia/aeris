package aeris.parts.api;

import aeris.identity.api.OrganisationShort;
import aeris.identity.api.PersonShort;
import java.time.Instant;
import java.util.UUID;

/**
 * New electronics in an old battery. They count from zero.
 *
 * @param cyclesBefore all cycles of the battery until then
 * @param exact false when nobody could read the old electronics any more
 */
public record ElectronicsChange(
        UUID id,
        Instant changedAt,
        int cyclesBefore,
        boolean exact,
        String note,
        OrganisationShort organisation,
        PersonShort person,
        Instant recordedAt) {}
