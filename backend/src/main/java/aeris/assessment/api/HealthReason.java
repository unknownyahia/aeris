package aeris.assessment.api;

/** Why a test gives no result, or why a result should not be trusted any more. */
public enum HealthReason {
    NO_MEASURED_CAPACITY,
    RATED_CAPACITY_MISSING,
    PROTOCOL_NOT_ACTIVE,
    SOURCE_NOT_CALIBRATED,
    OUTSIDE_PROTOCOL,
    NO_UNCERTAINTY,
    TEST_TOO_OLD,
    SIMULATED_ONLY
}
