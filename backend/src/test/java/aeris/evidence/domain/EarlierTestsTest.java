package aeris.evidence.domain;

import static org.junit.jupiter.api.Assertions.*;

import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.EvidenceValue;
import aeris.evidence.api.NewEvidence;
import aeris.evidence.api.Place;
import aeris.evidence.domain.EvidenceCheck.Before;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class EarlierTestsTest {
    private static final UUID ONE = new UUID(0, 1);
    private static final UUID OTHER = new UUID(0, 2);

    private static NewEvidence test(String at, String capacity, String cycles) {
        List<EvidenceValue> values = new ArrayList<>();
        if (capacity != null)
            values.add(
                    new EvidenceValue(
                            "DISCHARGE_CAPACITY",
                            new BigDecimal(capacity),
                            "Ah",
                            new BigDecimal("0.4")));
        if (cycles != null)
            values.add(new EvidenceValue("CYCLE_COUNT", new BigDecimal(cycles), "cycles", null));
        return new NewEvidence(
                capacity == null ? EvidenceKind.RESISTANCE_TEST : EvidenceKind.CAPACITY_TEST,
                Place.ON_BENCH,
                Instant.parse(at),
                null,
                null,
                values,
                null,
                null,
                null);
    }

    private static Before stored(String capacity, String at, String cycles, String cyclesAt) {
        return new Before(
                new BigDecimal(capacity),
                new BigDecimal("0.3"),
                Instant.parse(at),
                new BigDecimal(cycles),
                Instant.parse(cyclesAt),
                false);
    }

    @Test
    void theSecondTestOfABatterySeesTheFirstWhateverTheirOrder() {
        List<Before> known =
                EarlierTests.of(
                        List.of(ONE, OTHER, ONE),
                        List.of(
                                test("2026-12-03T08:00:00Z", "34.0", "120"),
                                test("2026-12-02T08:00:00Z", "30.0", "300"),
                                test("2026-12-01T08:00:00Z", "35.0", "100")),
                        List.of(Before.NOTHING, Before.NOTHING, Before.NOTHING));
        assertEquals(new BigDecimal("35.0"), known.get(0).capacityAh());
        assertEquals(new BigDecimal("100"), known.get(0).cycles());
        assertEquals(Instant.parse("2026-12-01T08:00:00Z"), known.get(0).cyclesAt());
        assertEquals(Before.NOTHING, known.get(1), "another battery says nothing about this one");
        assertEquals(Before.NOTHING, known.get(2), "the first one has nothing before it");
    }

    @Test
    void whicheverIsNewerCounts() {
        Before old = stored("36.0", "2026-11-01T08:00:00Z", "90", "2026-12-02T08:00:00Z");
        Before after =
                EarlierTests.of(
                                List.of(ONE, ONE),
                                List.of(
                                        test("2026-12-01T08:00:00Z", "35.0", "100"),
                                        test("2026-12-05T08:00:00Z", "34.0", "130")),
                                List.of(old, old))
                        .get(1);
        assertEquals(new BigDecimal("35.0"), after.capacityAh(), "from the file");
        assertEquals(new BigDecimal("0.4"), after.uncertaintyAh());
        assertEquals(new BigDecimal("90"), after.cycles(), "from a flight after the first row");
    }

    @Test
    void theSameDayIsADayInQatar() {
        List<UUID> parts = List.of(ONE, ONE, ONE);
        List<NewEvidence> tests =
                List.of(
                        test("2026-12-01T20:30:00Z", "35.0", null), // 23:30 in Doha
                        test("2026-12-01T21:30:00Z", "35.1", null), // half past midnight
                        test("2026-12-02T10:00:00Z", "35.2", null));
        List<Boolean> sameDay =
                EarlierTests.of(
                                parts,
                                tests,
                                List.of(Before.NOTHING, Before.NOTHING, Before.NOTHING))
                        .stream()
                        .map(Before::sameDay)
                        .toList();
        assertEquals(List.of(false, false, true), sameDay);
    }

    @Test
    void aResistanceIsNoSecondCapacityTestOfThatDay() {
        List<Before> known =
                EarlierTests.of(
                        List.of(ONE, ONE),
                        List.of(
                                test("2026-12-01T08:00:00Z", "35.0", null),
                                test("2026-12-01T09:00:00Z", null, "100")),
                        List.of(Before.NOTHING, Before.NOTHING));
        assertFalse(known.get(1).sameDay());
        assertEquals(new BigDecimal("35.0"), known.get(1).capacityAh());
    }
}
