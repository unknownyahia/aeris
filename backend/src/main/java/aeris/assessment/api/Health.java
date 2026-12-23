package aeris.assessment.api;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * What is left of a battery, as one test found it. Without a result, `reasons` says what is missing. A valid result can
 * carry the reason TEST_TOO_OLD: it was true on its day, but a new test is due.
 *
 * @param retentionPercent 82.9 means that 82.9% of the original capacity is left
 * @param uncertaintyPercent plus or minus, in points
 */
public record Health(
        Status status,
        BigDecimal retentionPercent,
        BigDecimal uncertaintyPercent,
        Word word,
        BigDecimal capacityAh,
        BigDecimal capacityUncertaintyAh,
        BigDecimal ratedCapacityAh,
        Instant measuredAt,
        Integer cycles,
        List<HealthReason> reasons,
        Kind kind,
        boolean simulated,
        Instant assessedAt,
        UUID assessmentId) {
    public enum Status {
        VALID,
        INSUFFICIENT_DATA,
        FAILED
    }

    public enum Kind {
        MEASURED_CAPACITY,
        ESTIMATED_CAPACITY
    }

    public enum Word {
        GOOD,
        WORN,
        WEAK;

        /** The word follows the rounded number, so "80%" never stands next to "Worn". */
        public static Word of(BigDecimal percent) {
            int whole = percent.setScale(0, RoundingMode.HALF_UP).intValueExact();
            return whole >= 80 ? GOOD : whole >= 60 ? WORN : WEAK;
        }
    }
}
