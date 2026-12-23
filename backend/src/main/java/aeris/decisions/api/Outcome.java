package aeris.decisions.api;

import aeris.identity.api.PersonShort;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** How a decision turned out. A second look later is a second record. */
public record Outcome(
        UUID id,
        How outcome,
        String note,
        Money moneySaved,
        Instant recordedAt,
        PersonShort person) {
    public enum How {
        AS_EXPECTED,
        BETTER,
        WORSE,
        FAILED_IN_USE,
        NOT_CARRIED_OUT
    }

    /** Less than zero when it cost more than it brought. */
    public record Money(BigDecimal amount, String currency) {}
}
