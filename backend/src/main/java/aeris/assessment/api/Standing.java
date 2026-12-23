package aeris.assessment.api;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * Where a part stands today.
 *
 * @param testId its newest capacity test
 * @param health the result of that test, or nothing when it was never tested
 * @param lastTestAt the last time somebody measured anything
 * @param nextTestDue 180 days after the last capacity test, or the day on which 50 more cycles were reached
 */
public record Standing(UUID testId, Health health, Instant lastTestAt, LocalDate nextTestDue) {
    public static final Standing UNTESTED = new Standing(null, null, null, null);
}
