package aeris.decisions.api;

import aeris.assessment.api.Finding;
import aeris.assessment.api.Health;
import aeris.identity.api.OrganisationShort;
import aeris.identity.api.PersonShort;
import aeris.parts.api.PartShort;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * What a person decided about a part, and everything around it. What only the own organisation may read is empty when
 * another one decided.
 *
 * @param health the result it was based on, as it was on that day
 * @param findings what supported that result and what could speak against it on that day
 * @param others what was possible too. An empty list: the person said that nothing else was. Nothing at all: nobody asked
 * @param person empty when another organisation decided
 */
public record Decision(
        UUID id,
        PartShort part,
        Route route,
        String reason,
        Route suggestedRoute,
        UUID assessmentId,
        Health health,
        List<Finding> findings,
        List<OtherRoute> others,
        OrganisationShort organisation,
        PersonShort person,
        Instant decidedAt,
        UUID replaces,
        UUID replacedBy,
        List<Outcome> outcomes,
        List<Opinion> opinions) {}
