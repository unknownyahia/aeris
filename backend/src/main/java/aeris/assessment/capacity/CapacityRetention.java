package aeris.assessment.capacity;

import static aeris.assessment.api.HealthReason.*;

import aeris.assessment.api.HealthReason;
import aeris.evidence.api.Basis;
import aeris.evidence.api.CapacityTest;
import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.List;

/**
 * The method CAPACITY-RETENTION, version 1. It is simple on purpose, so anybody can check it with a calculator:
 *
 * <pre>
 * retention   = measured capacity / rated capacity
 * uncertainty = retention x (uncertainty of the measurement / measured capacity)
 * </pre>
 *
 * The rated capacity counts as exact. A number comes out only when nothing is missing. Otherwise every reason is named.
 */
public final class CapacityRetention {
    public static final String METHOD = "CAPACITY-RETENTION";
    public static final String VERSION = "1";
    private static final int DIGITS = 6;

    /** `retention` 0.829 means that 82.9% is left. Both numbers are empty when there are reasons. */
    public record Result(
            BigDecimal retention,
            BigDecimal uncertainty,
            List<HealthReason> reasons,
            boolean simulated) {
        public boolean valid() {
            return reasons.isEmpty();
        }
    }

    private CapacityRetention() {}

    /** `demo` says that the organisation is a demo. Only there may simulated values give a result. */
    public static Result of(CapacityTest test, boolean demo) {
        List<HealthReason> reasons = new ArrayList<>();
        boolean simulated = test.basis() == Basis.SIMULATED;
        if (simulated && !demo) reasons.add(SIMULATED_ONLY);
        if (!simulated && test.basis() != Basis.MEASURED) reasons.add(NO_MEASURED_CAPACITY);
        if (test.ratedCapacityAh() == null) reasons.add(RATED_CAPACITY_MISSING);
        if (!test.protocolActive()) reasons.add(PROTOCOL_NOT_ACTIVE);
        if (!test.calibrated()) reasons.add(SOURCE_NOT_CALIBRATED);
        if (!test.insideProtocol()) reasons.add(OUTSIDE_PROTOCOL);
        if (test.uncertaintyAh() == null || test.uncertaintyAh().signum() == 0)
            reasons.add(NO_UNCERTAINTY);
        if (!reasons.isEmpty()) return new Result(null, null, List.copyOf(reasons), simulated);
        return new Result(
                test.capacityAh()
                        .divide(test.ratedCapacityAh(), MathContext.DECIMAL64)
                        .setScale(DIGITS, RoundingMode.HALF_UP),
                test.uncertaintyAh()
                        .divide(test.ratedCapacityAh(), MathContext.DECIMAL64)
                        .setScale(DIGITS, RoundingMode.HALF_UP),
                List.of(),
                simulated);
    }
}
