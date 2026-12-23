package aeris.evidence.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * A capacity test with everything that decides whether its number counts.
 *
 * @param calibrated the test device had a valid calibration on that day
 * @param insideProtocol temperature and current stayed inside the limits of the protocol
 */
public record CapacityTest(
        UUID evidenceId,
        UUID partId,
        Instant observedAt,
        Basis basis,
        BigDecimal capacityAh,
        BigDecimal uncertaintyAh,
        Integer cycles,
        ProtocolName protocol,
        boolean protocolActive,
        boolean insideProtocol,
        boolean calibrated,
        BigDecimal ratedCapacityAh) {
    /** A battery does not get better. So much more of its rated capacity than the test before is odd. */
    public static final BigDecimal ODDLY_BETTER = new BigDecimal("0.02");
}
