package aeris.evidence.domain;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.math.BigDecimal;
import java.util.List;

/** A written test method. AERIS checks the limits in its body itself. */
public record Protocol(String code, String version, Status status, Body body) {
    public enum Status {
        DRAFT,
        ACTIVE,
        RETIRED
    }

    /**
     * @param dischargeRate the current as a share of the rated capacity: 0.2 means 8.2 A for 41 Ah
     * @param dischargeRateTolerance how far the current may be off, as a share of it
     * @param demoOnly made for the demo, so it never counts for a real test
     */
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Body(
            BigDecimal dischargeRate,
            BigDecimal dischargeRateTolerance,
            Range startTemperatureC,
            List<String> requires,
            List<String> asksFor,
            List<String> requiresUncertainty,
            Boolean demoOnly) {
        public Body {
            requires = requires == null ? List.of() : requires;
            asksFor = asksFor == null ? List.of() : asksFor;
            requiresUncertainty = requiresUncertainty == null ? List.of() : requiresUncertainty;
        }
    }

    public record Range(BigDecimal minimum, BigDecimal maximum) {
        boolean contains(BigDecimal value) {
            return value.compareTo(minimum) >= 0 && value.compareTo(maximum) <= 0;
        }
    }

    /** For a test from the time when nobody had replaced the protocol yet. */
    public Protocol stillAllowed() {
        return status == Status.RETIRED ? new Protocol(code, version, Status.ACTIVE, body) : this;
    }

    /** Did the test stay inside the limits? What was not measured cannot be inside. */
    public boolean covers(
            BigDecimal startTemperature, BigDecimal current, BigDecimal ratedCapacityAh) {
        if (body.startTemperatureC() != null
                && (startTemperature == null
                        || !body.startTemperatureC().contains(startTemperature))) return false;
        if (body.dischargeRate() == null || ratedCapacityAh == null) return true;
        if (current == null) return false;
        BigDecimal target = body.dischargeRate().multiply(ratedCapacityAh);
        BigDecimal tolerance =
                body.dischargeRateTolerance() == null
                        ? BigDecimal.ZERO
                        : target.multiply(body.dischargeRateTolerance());
        return current.subtract(target).abs().compareTo(tolerance) <= 0;
    }
}
