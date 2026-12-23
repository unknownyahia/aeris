package aeris.assessment.capacity;

import static aeris.assessment.api.HealthReason.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.assessment.api.Health.Word;
import aeris.assessment.api.HealthReason;
import aeris.evidence.api.Basis;
import aeris.evidence.api.CapacityTest;
import aeris.evidence.api.ProtocolName;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;

class CapacityRetentionTest {
    private static CapacityTest test(
            String basis,
            String capacity,
            String uncertainty,
            boolean active,
            boolean inside,
            boolean calibrated,
            String rated) {
        return new CapacityTest(
                UUID.randomUUID(),
                UUID.randomUUID(),
                Instant.now(),
                Basis.valueOf(basis),
                new BigDecimal(capacity),
                uncertainty == null ? null : new BigDecimal(uncertainty),
                null,
                new ProtocolName("CAP-TEST", "1.0"),
                active,
                inside,
                calibrated,
                rated == null ? null : new BigDecimal(rated));
    }

    @Test
    void theExampleOfTheProtocolGivesTheNumbersOfTheProtocol() {
        // 34.0 Ah of 41 Ah, meter 0.5%, repeatability 1%: 34.0 x 1.118% = 0.38 Ah
        var result =
                CapacityRetention.of(
                        test("MEASURED", "34.0", "0.38", true, true, true, "41"), false);
        assertTrue(result.valid());
        assertEquals(0.829, result.retention().doubleValue(), 0.0005);
        assertEquals(0.009, result.uncertainty().doubleValue(), 0.0005);
        assertFalse(result.simulated());
    }

    static Stream<Object[]> missing() {
        return Stream.of(
                new Object[] {
                    test("DECLARED", "34", "0.4", true, true, true, "41"),
                    List.of(NO_MEASURED_CAPACITY)
                },
                new Object[] {
                    test("ESTIMATED", "34", "0.4", true, true, true, "41"),
                    List.of(NO_MEASURED_CAPACITY)
                },
                new Object[] {
                    test("SIMULATED", "34", "0.4", true, true, true, "41"), List.of(SIMULATED_ONLY)
                },
                new Object[] {
                    test("MEASURED", "34", "0.4", true, true, true, null),
                    List.of(RATED_CAPACITY_MISSING)
                },
                new Object[] {
                    test("MEASURED", "34", "0.4", false, true, true, "41"),
                    List.of(PROTOCOL_NOT_ACTIVE)
                },
                new Object[] {
                    test("MEASURED", "34", "0.4", true, true, false, "41"),
                    List.of(SOURCE_NOT_CALIBRATED)
                },
                new Object[] {
                    test("MEASURED", "34", "0.4", true, false, true, "41"),
                    List.of(OUTSIDE_PROTOCOL)
                },
                new Object[] {
                    test("MEASURED", "34", null, true, true, true, "41"), List.of(NO_UNCERTAINTY)
                },
                new Object[] {
                    test("MEASURED", "34", "0", true, true, true, "41"), List.of(NO_UNCERTAINTY)
                },
                new Object[] {
                    test("MEASURED", "34", "0.4", false, true, false, "41"),
                    List.of(PROTOCOL_NOT_ACTIVE, SOURCE_NOT_CALIBRATED)
                });
    }

    @ParameterizedTest
    @MethodSource("missing")
    void withoutEverythingThereIsNoNumberButEveryReason(
            CapacityTest test, List<HealthReason> reasons) {
        var result = CapacityRetention.of(test, false);
        assertEquals(reasons, result.reasons());
        assertNull(result.retention());
        assertNull(result.uncertainty());
    }

    @Test
    void aDemoShowsSimulatedValuesAndSaysSo() {
        var result =
                CapacityRetention.of(test("SIMULATED", "34", "0.4", true, true, true, "41"), true);
        assertTrue(result.valid() && result.simulated());
    }

    @ParameterizedTest
    @CsvSource({
        "100, GOOD",
        "80, GOOD",
        "79.5, GOOD",
        "79.4, WORN",
        "60, WORN",
        "59.5, WORN",
        "59.4, WEAK",
        "0, WEAK"
    })
    void theWordFollowsTheRoundedNumber(String percent, Word word) {
        assertEquals(word, Word.of(new BigDecimal(percent)));
    }
}
