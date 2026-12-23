package aeris.assessment.capacity;

import static aeris.assessment.api.Finding.Code.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.assessment.api.Finding;
import aeris.assessment.api.Finding.Code;
import aeris.assessment.capacity.HowSure.Around;
import aeris.assessment.capacity.HowSure.Remark;
import aeris.assessment.capacity.HowSure.Tested;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** What supports a result, what speaks against it, and what is missing. */
class HowSureTest {
    private static final Instant TESTED = Instant.parse("2026-12-12T08:00:00Z");
    private static final Instant NOW = Instant.parse("2026-12-22T09:00:00Z");
    private static final BigDecimal RATED = new BigDecimal("41");
    private static final Around PROVEN =
            new Around(false, false, "report.pdf", null, false, false, false, List.of());

    private static Tested test(int daysBefore, String capacity) {
        return test(daysBefore, capacity, "0.4", 180, false);
    }

    private static Tested test(
            int daysBefore, String capacity, String exact, Integer cycles, boolean simulated) {
        return new Tested(
                UUID.randomUUID(),
                TESTED.minus(Duration.ofDays(daysBefore)),
                new BigDecimal(capacity),
                new BigDecimal(exact),
                RATED,
                percent(capacity),
                percent(exact),
                cycles,
                simulated);
    }

    private static BigDecimal percent(String ampereHours) {
        return new BigDecimal(ampereHours).movePointRight(2).divide(RATED, 1, RoundingMode.HALF_UP);
    }

    private static List<Code> codes(Tested newest, Around around, Tested... earlier) {
        return HowSure.of(newest, List.of(earlier), around, NOW).stream()
                .map(Finding::code)
                .toList();
    }

    @Test
    void aSecondTestSupportsTheResultOrSpeaksAgainstIt() {
        Tested newest = test(0, "34.0");
        assertEquals(
                List.of(SECOND_TEST_AGREES, CONDITIONS_MET, FILE_ATTACHED),
                codes(newest, PROVEN, test(2, "34.8")),
                "33.6 to 34.4 and 34.4 to 35.2 touch");
        assertEquals(
                List.of(SECOND_TEST_DIFFERS, CONDITIONS_MET, FILE_ATTACHED),
                codes(newest, PROVEN, test(2, "34.9")));
        Finding other = HowSure.of(newest, List.of(test(2, "36.9")), PROVEN, NOW).getFirst();
        assertEquals(2, other.days());
        assertEquals(new BigDecimal("36.9"), other.capacityAh());
        assertEquals(new BigDecimal("90.0"), other.retentionPercent());
        assertEquals(Finding.Side.AGAINST, other.says());
    }

    @Test
    void onlyWithinTwoWeeksIsItASecondTest() {
        assertEquals(
                List.of(SECOND_TEST_AGREES, CONDITIONS_MET, FILE_ATTACHED),
                codes(test(0, "34.0"), PROVEN, test(14, "34.0")));
        assertEquals(
                List.of(CONDITIONS_MET, FITS_TEST_BEFORE, FILE_ATTACHED, NOT_REPEATED),
                codes(test(0, "34.0"), PROVEN, test(15, "34.0")));
    }

    @Test
    void whoeverTestedOnceHearsUntilWhenASecondTestCounts() {
        Finding once = HowSure.of(test(0, "34.0"), List.of(), PROVEN, NOW).getLast();
        assertEquals(NOT_REPEATED, once.code());
        assertEquals(Finding.Side.MISSING, once.says());
        assertEquals(TESTED.plus(Duration.ofDays(14)), once.at());
        Instant later = TESTED.plus(Duration.ofDays(15));
        assertNull(
                HowSure.of(test(0, "34.0"), List.of(), PROVEN, later).getLast().at(),
                "then it is too late for that");
    }

    @Test
    void aValueThatJumpsIsOdd() {
        Tested newest = test(0, "30.0"); // 73.2 plus or minus 1.0
        assertTrue(codes(newest, PROVEN, test(90, "35.0")).contains(FELL_FAST), "12.2 points");
        assertTrue(codes(newest, PROVEN, test(91, "35.0")).contains(FITS_TEST_BEFORE));
        assertTrue(
                codes(newest, PROVEN, test(90, "34.9")).contains(FITS_TEST_BEFORE),
                "11.9 points are not 10 points beyond the plus or minus");
        assertTrue(codes(newest, PROVEN, test(200, "28.9")).contains(BETTER_THAN_BEFORE));
        assertTrue(
                codes(newest, PROVEN, test(200, "29.2")).contains(FITS_TEST_BEFORE),
                "2 points better is still within the plus or minus of both");
        assertTrue(codes(test(0, "42.0"), PROVEN).contains(ABOVE_RATED_CAPACITY));
        assertFalse(codes(test(0, "41.4"), PROVEN).contains(ABOVE_RATED_CAPACITY));
    }

    @Test
    void onlyTheLastTestBeforeIsCompared() {
        List<Code> found =
                codes(
                        test(0, "34.0"),
                        PROVEN,
                        test(100, "34.5"),
                        test(120, "39.9"),
                        test(130, "20"));
        assertEquals(List.of(CONDITIONS_MET, FITS_TEST_BEFORE, FILE_ATTACHED, NOT_REPEATED), found);
    }

    @Test
    void aMadeUpNumberIsNeverComparedWithAMeasuredOne() {
        Tested madeUp = test(2, "34.0", "0.4", 180, true);
        assertEquals(
                List.of(CONDITIONS_MET, FILE_ATTACHED, NOT_REPEATED),
                codes(test(0, "34.0"), PROVEN, madeUp));
        assertEquals(
                List.of(SIMULATED, CONDITIONS_MET, FILE_ATTACHED, NOT_REPEATED),
                codes(madeUp, PROVEN, test(3, "34.0")));
    }

    @Test
    void whatNobodyCanCheckIsMissing() {
        Tested typed = test(0, "34.0", "0.4", null, false);
        Around bare = new Around(false, false, null, null, false, false, false, List.of());
        assertEquals(List.of(CONDITIONS_MET, NOT_REPEATED, NO_FILE, NO_CYCLES), codes(typed, bare));
        Around waiting = new Around(false, false, null, null, true, false, false, List.of());
        assertFalse(codes(typed, waiting).contains(NO_FILE), "the virus scanner is looking at it");
        Around sent = new Around(false, true, null, null, false, false, false, List.of());
        assertEquals(
                List.of(CONDITIONS_MET, SENT_BY_DEVICE, NOT_REPEATED, NO_CYCLES),
                codes(typed, sent),
                "nobody typed it, so nobody mistyped it");
        Around loaded =
                new Around(false, false, null, "bench-2.csv", false, false, false, List.of());
        assertEquals(
                List.of(CONDITIONS_MET, FROM_FILE, NOT_REPEATED, NO_CYCLES),
                codes(typed, loaded),
                "the table is there to look at");
        Around both =
                new Around(
                        false, false, "report.pdf", "bench-2.csv", false, false, false, List.of());
        assertFalse(codes(typed, both).contains(FROM_FILE), "the report of the device says more");
    }

    @Test
    void whatSpeaksAgainstItStandsFirst() {
        Remark dent = new Remark(UUID.randomUUID(), NOW.minusSeconds(60), "A dent at the corner");
        Around trouble =
                new Around(true, false, "report.pdf", null, false, true, true, List.of(dent));
        List<Finding> found = HowSure.of(test(0, "34.0"), List.of(test(3, "20")), trouble, NOW);
        assertEquals(
                List.of(
                        NUMBER_ON_TWO,
                        SECOND_TEST_DIFFERS,
                        CYCLES_DO_NOT_FIT,
                        TEST_TOO_OLD,
                        REMARK,
                        CONDITIONS_MET,
                        FILE_ATTACHED),
                found.stream().map(Finding::code).toList());
        assertEquals("A dent at the corner", found.get(4).text());
        assertEquals(10, found.get(3).days());
        assertEquals("report.pdf", found.getLast().text());
    }
}
