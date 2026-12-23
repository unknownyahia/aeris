package aeris.assessment.api;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * One thing that supports the newest result of a part, speaks against it, or is missing.
 *
 * @param evidenceId the other test, or the remark
 * @param at when that was. For NOT_REPEATED the last moment at which a second test still counts as one
 * @param days between the two tests, or since the test
 * @param capacityAh what the other test measured
 * @param text the words of a remark, or the name of the file
 */
public record Finding(
        Code code,
        UUID evidenceId,
        Instant at,
        Integer days,
        BigDecimal capacityAh,
        BigDecimal capacityUncertaintyAh,
        BigDecimal retentionPercent,
        String text) {
    public enum Side {
        FOR,
        AGAINST,
        MISSING,
        /** The words of a person. AERIS does not know what they mean for the result. */
        SAID
    }

    /** In the order in which a person should read them. */
    public enum Code {
        SIMULATED(Side.AGAINST),
        NUMBER_ON_TWO(Side.AGAINST),
        SECOND_TEST_DIFFERS(Side.AGAINST),
        FELL_FAST(Side.AGAINST),
        BETTER_THAN_BEFORE(Side.AGAINST),
        ABOVE_RATED_CAPACITY(Side.AGAINST),
        CYCLES_DO_NOT_FIT(Side.AGAINST),
        TEST_TOO_OLD(Side.AGAINST),
        REMARK(Side.SAID),
        SECOND_TEST_AGREES(Side.FOR),
        CONDITIONS_MET(Side.FOR),
        FITS_TEST_BEFORE(Side.FOR),
        SENT_BY_DEVICE(Side.FOR),
        FILE_ATTACHED(Side.FOR),
        FROM_FILE(Side.FOR),
        NOT_REPEATED(Side.MISSING),
        NO_FILE(Side.MISSING),
        NO_CYCLES(Side.MISSING);

        private final Side side;

        Code(Side side) {
            this.side = side;
        }
    }

    public Finding(Code code) {
        this(code, null, null, null, null, null, null, null);
    }

    @JsonProperty(access = JsonProperty.Access.READ_ONLY)
    public Side says() {
        return code.side;
    }
}
