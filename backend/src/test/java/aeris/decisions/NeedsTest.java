package aeris.decisions;

import static org.junit.jupiter.api.Assertions.*;

import aeris.decisions.api.Route;
import aeris.decisions.api.WorkKind;
import aeris.decisions.domain.Needs;
import aeris.decisions.domain.Needs.Battery;
import aeris.decisions.domain.Needs.Decided;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** When a battery needs a person, and when it does not. */
class NeedsTest {
    private static final LocalDate TODAY = LocalDate.parse("2026-12-22");
    private static final UUID PART = UUID.randomUUID();
    private static final UUID TEST = UUID.randomUUID();
    private static final UUID OLD_TEST = UUID.randomUUID();
    private static final UUID DECISION = UUID.randomUUID();
    private static final Instant ASSESSED = Instant.parse("2026-12-10T09:00:00Z");
    private static final LocalDate LATER = LocalDate.parse("2027-06-08");

    /** Weak, tested on 10 December, in use and at home. */
    private static Battery weak(Decided decided) {
        return battery(TEST, false, LATER, decided);
    }

    private static Battery battery(UUID test, Boolean good, LocalDate due, Decided decided) {
        return new Battery(
                PART,
                true,
                true,
                true,
                LocalDate.parse("2026-01-10"),
                null,
                test,
                test == null ? null : ASSESSED,
                good,
                due,
                decided,
                null);
    }

    private static Decided decided(Route route, String day, UUID test, boolean counts) {
        return new Decided(DECISION, route, Instant.parse(day + "T12:00:00Z"), test, counts, false);
    }

    private static List<String> needs(Battery battery) {
        return Needs.of(battery, TODAY).stream()
                .map(n ->
                        n.kind()
                                + " "
                                + (n.about().equals(TEST)
                                        ? "test"
                                        : n.about().equals(OLD_TEST)
                                                ? "old test"
                                                : n.about().equals(DECISION) ? "decision" : "part"))
                .toList();
    }

    @Test
    void aWeakBatteryNeedsADecisionUntilSomebodyDecides() {
        assertEquals(List.of("DECISION_NEEDED test"), needs(weak(null)));
        assertEquals(List.of(), needs(weak(decided(Route.KEEP, "2026-12-11", TEST, true))));
        assertEquals(
                List.of("DECISION_NEEDED test"),
                needs(weak(decided(Route.KEEP, "2026-11-01", OLD_TEST, true))),
                "that was before the new test");
        assertEquals(
                List.of(),
                needs(weak(decided(Route.REPAIR, "2026-12-12", null, false))),
                "without a test, but later than the result");
        assertEquals(
                List.of(), needs(battery(TEST, true, LATER, null)), "a good one needs nothing");
        assertEquals(List.of(), needs(battery(TEST, null, LATER, null)), "no number, no question");
    }

    @Test
    void whoDecidedWithAWrongTestLooksAgain() {
        assertEquals(
                List.of("DECISION_NEEDED old test"),
                needs(
                        battery(
                                TEST,
                                true,
                                LATER,
                                decided(Route.RECYCLE, "2026-12-01", OLD_TEST, false))),
                "also when the battery turned out to be good");
    }

    @Test
    void aTestIsDueWhenItsDayComes() {
        assertEquals(List.of("TEST_DUE test"), needs(battery(TEST, true, TODAY, null)));
        assertEquals(List.of(), needs(battery(TEST, true, TODAY.plusDays(1), null)));
        assertEquals(
                List.of(),
                needs(battery(TEST, true, TODAY, decided(Route.REUSE, "2026-12-15", TEST, true))),
                "nobody tests what leaves");
        assertEquals(List.of("TEST_DUE part"), needs(battery(null, null, null, null)));
        Battery fresh =
                new Battery(
                        PART, true, true, false, null, null, null, null, null, null, null, null);
        assertEquals(List.of(), needs(fresh), "a battery that nobody has used can wait");
        Battery away =
                new Battery(
                        PART, true, false, true, null, null, null, null, null, null, null, null);
        assertEquals(List.of(), needs(away), "somebody else has it in hand");
    }

    @Test
    void testAgainMeansTestNow() {
        assertEquals(
                List.of("TEST_DUE decision"),
                needs(weak(decided(Route.TEST_AGAIN, "2026-12-11", TEST, true))));
        assertEquals(
                List.of("DECISION_NEEDED test"),
                needs(weak(decided(Route.TEST_AGAIN, "2026-12-01", OLD_TEST, true))),
                "the new test is there, so now it is about the battery again");
    }

    @Test
    void afterNinetyDaysSomebodyLooksBack() {
        assertEquals(
                List.of("OUTCOME_MISSING decision"),
                needs(battery(TEST, true, LATER, decided(Route.KEEP, "2026-09-23", TEST, true))));
        assertEquals(
                List.of(),
                needs(battery(TEST, true, LATER, decided(Route.KEEP, "2026-09-24", TEST, true))));
        assertEquals(
                List.of("TEST_DUE decision"),
                needs(
                        battery(
                                TEST,
                                true,
                                LATER,
                                decided(Route.TEST_AGAIN, "2026-01-24", TEST, true))),
                "a new test answers that by itself");
        Battery sold =
                new Battery(
                        PART,
                        false,
                        false,
                        true,
                        null,
                        null,
                        TEST,
                        ASSESSED,
                        false,
                        TODAY,
                        decided(Route.REUSE, "2026-08-01", TEST, true),
                        null);
        assertEquals(
                List.of("OUTCOME_MISSING decision"),
                needs(sold),
                "it belongs to somebody else now, but the decision is ours");
    }

    /** Weak, and in a drone since this day. */
    private static Battery flying(String since, boolean here, Decided decided) {
        return new Battery(
                PART,
                true,
                here,
                true,
                LocalDate.parse("2026-01-10"),
                Instant.parse(since + "T08:00:00Z"),
                TEST,
                ASSESSED,
                false,
                LATER,
                decided,
                null);
    }

    @Test
    void whatSomebodyDecidedToMoveHasToComeOutOfItsDrone() {
        String before = "2026-03-04";
        for (Route route :
                List.of(Route.REUSE, Route.REPAIR, Route.REFURBISH, Route.HARVEST, Route.RECYCLE)) {
            Decided today = decided(route, "2026-12-12", TEST, true);
            assertEquals(List.of("TAKE_OUT decision"), needs(flying(before, true, today)));
            assertEquals(List.of(), needs(weak(today)), "it lies on the shelf");
            assertEquals(
                    List.of(),
                    needs(flying("2026-12-20", true, today)),
                    "somebody put it in after the decision, for example after the repair");
            assertEquals(
                    List.of(),
                    needs(flying(before, false, today)),
                    "it is with somebody else, and so is the drone");
        }
        assertEquals(
                List.of(),
                needs(flying(before, true, decided(Route.KEEP, "2026-12-12", TEST, true))));
        assertEquals(
                List.of("TEST_DUE decision"),
                needs(flying(before, true, decided(Route.TEST_AGAIN, "2026-12-11", TEST, true))),
                "a test is possible where it is");
        // First somebody looks again whether the decision is still right.
        assertEquals(
                List.of("DECISION_NEEDED old test"),
                needs(flying(before, true, decided(Route.RECYCLE, "2026-12-01", OLD_TEST, false))));
        assertEquals(
                List.of("DECISION_NEEDED test"),
                needs(flying(before, true, decided(Route.RECYCLE, "2026-12-01", OLD_TEST, true))));
    }

    @Test
    void aBlockedFileWaitsForAGoodOne() {
        UUID file = UUID.randomUUID();
        Battery battery =
                new Battery(
                        PART, true, true, true, null, null, TEST, ASSESSED, true, LATER, null,
                        file);
        assertEquals(
                List.of(new Needs.Need(WorkKind.FILE_BLOCKED, file, null)),
                Needs.of(battery, TODAY));
    }
}
