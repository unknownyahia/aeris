package aeris.decisions.domain;

import aeris.decisions.api.Route;
import aeris.decisions.api.WorkKind;
import aeris.shared.Days;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** What a battery needs from a person today. Only rules, so each one can be read and tried by itself. */
public final class Needs {
    /** After so many days, AERIS asks how a decision turned out. */
    public static final int OUTCOME_DAYS = 90;

    /**
     * One to-do that should be there.
     *
     * @param about the test, the decision or the file behind it
     * @param dueOn the day on which it was due, if there is one
     */
    public record Need(WorkKind kind, UUID about, LocalDate dueOn) {}

    /**
     * The own decision that counts today.
     *
     * @param test the test behind it, if there was one
     * @param testCounts nobody has corrected that test or taken it back since
     */
    public record Decided(
            UUID id, Route route, Instant at, UUID test, boolean testCounts, boolean hasOutcome) {}

    /**
     * A battery as it is now.
     *
     * @param mine it belongs to this organisation and is in use
     * @param here nobody else has it in hand
     * @param used it was in a drone or in the air at least once
     * @param inSince when it went into the drone that it is in. Empty when it is in none
     * @param test the newest capacity test
     * @param assessedAt when its result was calculated
     * @param good the result has a number, and it says "Good". Empty without a number
     * @param nextTestDue the day of the next test. Empty when it was never tested
     */
    public record Battery(
            UUID part,
            boolean mine,
            boolean here,
            boolean used,
            LocalDate usedSince,
            Instant inSince,
            UUID test,
            Instant assessedAt,
            Boolean good,
            LocalDate nextTestDue,
            Decided decided,
            UUID blockedFile) {}

    private Needs() {}

    public static List<Need> of(Battery b, LocalDate today) {
        List<Need> needs = new ArrayList<>();
        Decided d = b.decided();
        if (b.mine()) {
            if (d != null && d.test() != null && !d.testCounts())
                needs.add(new Need(WorkKind.DECISION_NEEDED, d.test(), null));
            else if (Boolean.FALSE.equals(b.good()) && !isDecided(b, d))
                needs.add(new Need(WorkKind.DECISION_NEEDED, b.test(), null));
            else if (b.here() && hasToComeOut(b, d))
                needs.add(new Need(WorkKind.TAKE_OUT, d.id(), Days.of(d.at())));
            if (b.here()) test(b, d, today, needs);
        }
        if (d != null && d.route() != Route.TEST_AGAIN && !d.hasOutcome()) {
            LocalDate ask = Days.of(d.at()).plusDays(OUTCOME_DAYS);
            if (!today.isBefore(ask)) needs.add(new Need(WorkKind.OUTCOME_MISSING, d.id(), ask));
        }
        if (b.blockedFile() != null)
            needs.add(new Need(WorkKind.FILE_BLOCKED, b.blockedFile(), null));
        return needs;
    }

    /** Somebody has decided with this test, or later than its result. */
    private static boolean isDecided(Battery b, Decided d) {
        return d != null && (b.test().equals(d.test()) || !d.at().isBefore(b.assessedAt()));
    }

    /** It has been in this drone since before the decision. What went in later was somebody's own will. */
    private static boolean hasToComeOut(Battery b, Decided d) {
        return d != null
                && d.route().outside()
                && b.inSince() != null
                && !b.inSince().isAfter(d.at());
    }

    private static void test(Battery b, Decided d, LocalDate today, List<Need> needs) {
        if (d != null && d.route() == Route.TEST_AGAIN && !testedSince(b, d)) {
            needs.add(new Need(WorkKind.TEST_DUE, d.id(), Days.of(d.at())));
            return;
        }
        // What leaves the fleet is not tested again.
        if (d != null && d.route().leaves()) return;
        if (b.nextTestDue() != null) {
            if (!b.nextTestDue().isAfter(today))
                needs.add(new Need(WorkKind.TEST_DUE, b.test(), b.nextTestDue()));
        } else if (b.used()) needs.add(new Need(WorkKind.TEST_DUE, b.part(), b.usedSince()));
    }

    /** A new test came after the decision. A new calculation with the same test is none. */
    private static boolean testedSince(Battery b, Decided d) {
        return b.test() != null && !b.test().equals(d.test()) && b.assessedAt().isAfter(d.at());
    }
}
