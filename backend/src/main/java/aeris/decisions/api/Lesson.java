package aeris.decisions.api;

import aeris.identity.api.PersonShort;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * The same slip happened several times. A person looks for the cause and says what changes, so it does not happen again.
 *
 * @param slip the reason that stands next to the corrections
 * @param device where it happened. Empty when it happened with several
 * @param person whose tests they were. Empty when they belong to several
 * @param earlier the last time somebody changed something because of it
 */
public record Lesson(
        UUID id,
        String slip,
        Named device,
        PersonShort person,
        List<Test> tests,
        Instant openedAt,
        Earlier earlier,
        String cause,
        String change,
        PersonShort answeredBy,
        Instant answeredAt) {
    public record Named(UUID id, String name) {}

    public record Test(
            UUID evidenceId,
            UUID partId,
            String partCode,
            Instant observedAt,
            Instant correctedAt) {}

    public record Earlier(UUID id, String cause, String change, Instant answeredAt) {}
}
