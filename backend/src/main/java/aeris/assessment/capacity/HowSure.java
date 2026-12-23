package aeris.assessment.capacity;

import static aeris.assessment.api.Finding.Code.*;

import aeris.assessment.api.Finding;
import aeris.assessment.api.Finding.Code;
import aeris.evidence.api.CapacityTest;
import aeris.shared.Days;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * How sure the newest result of a battery is. It only compares what stands in the records, and it never changes the
 * number. The limits are a starting point, like those of "Good" and "Weak". No expert has confirmed them.
 */
final class HowSure {
    /** Two tests so close together measure the same battery, so they must say the same. */
    static final int SECOND_TEST_DAYS = 14;

    /** Losing so much in so few days is more than a battery normally does. */
    static final int FAST_DAYS = 90;

    static final BigDecimal FAST_POINTS = BigDecimal.TEN;
    static final BigDecimal BETTER_POINTS = CapacityTest.ODDLY_BETTER.movePointRight(2);

    /** A test with a valid result. */
    record Tested(
            UUID evidence,
            Instant at,
            BigDecimal capacityAh,
            BigDecimal capacityUncertaintyAh,
            BigDecimal ratedCapacityAh,
            BigDecimal percent,
            BigDecimal points,
            Integer cycles,
            boolean simulated) {}

    record Remark(UUID evidence, Instant at, String words) {}

    /** Around the newest test. `file` is the name of one that anybody may open. */
    record Around(
            boolean cyclesOdd,
            boolean sentByDevice,
            String file,
            String table,
            boolean fileWaits,
            boolean numberOnTwo,
            boolean tooOld,
            List<Remark> remarks) {}

    private HowSure() {}

    static List<Finding> of(Tested newest, List<Tested> earlier, Around around, Instant now) {
        List<Finding> found = new ArrayList<>();
        found.add(new Finding(CONDITIONS_MET));
        if (newest.simulated()) found.add(new Finding(SIMULATED));
        if (around.numberOnTwo()) found.add(new Finding(NUMBER_ON_TWO));
        if (around.cyclesOdd()) found.add(new Finding(CYCLES_DO_NOT_FIT));
        if (newest.capacityAh()
                        .subtract(newest.capacityUncertaintyAh())
                        .compareTo(newest.ratedCapacityAh())
                > 0) found.add(new Finding(ABOVE_RATED_CAPACITY));
        // A made-up number and a measured one say nothing about each other.
        List<Tested> alike =
                earlier.stream().filter(t -> t.simulated() == newest.simulated()).toList();
        List<Tested> second =
                alike.stream().filter(t -> days(t, newest) <= SECOND_TEST_DAYS).toList();
        for (Tested other : second)
            found.add(
                    about(
                            other,
                            newest,
                            agree(newest, other) ? SECOND_TEST_AGREES : SECOND_TEST_DIFFERS));
        alike.stream()
                .filter(t -> days(t, newest) > SECOND_TEST_DAYS)
                .findFirst()
                .ifPresent(before -> found.add(about(before, newest, since(before, newest))));
        if (around.tooOld())
            found.add(
                    new Finding(
                            TEST_TOO_OLD,
                            null,
                            newest.at(),
                            days(newest.at(), now),
                            null,
                            null,
                            null,
                            null));
        for (Remark r : around.remarks())
            found.add(new Finding(REMARK, r.evidence(), r.at(), null, null, null, null, r.words()));
        if (around.sentByDevice()) found.add(new Finding(SENT_BY_DEVICE));
        if (around.file() != null) found.add(named(FILE_ATTACHED, newest, around.file()));
        else if (around.table() != null) found.add(named(FROM_FILE, newest, around.table()));
        else if (!around.sentByDevice() && !around.fileWaits()) found.add(new Finding(NO_FILE));
        if (newest.cycles() == null) found.add(new Finding(NO_CYCLES));
        if (second.isEmpty()) {
            Instant until = newest.at().plus(Duration.ofDays(SECOND_TEST_DAYS));
            found.add(
                    new Finding(
                            NOT_REPEATED,
                            null,
                            until.isAfter(now) ? until : null,
                            null,
                            null,
                            null,
                            null,
                            null));
        }
        found.sort(Comparator.comparing(Finding::code));
        return List.copyOf(found);
    }

    /** Something about the newest test that stands in a file with this name. */
    private static Finding named(Finding.Code code, Tested newest, String file) {
        return new Finding(code, newest.evidence(), null, null, null, null, null, file);
    }

    /** What the last test before says about this one. */
    private static Code since(Tested before, Tested newest) {
        BigDecimal lost = before.percent().subtract(newest.percent());
        BigDecimal exact = before.points().add(newest.points());
        if (lost.negate().compareTo(exact) > 0 && lost.negate().compareTo(BETTER_POINTS) > 0)
            return BETTER_THAN_BEFORE;
        return lost.subtract(exact).compareTo(FAST_POINTS) >= 0 && days(before, newest) <= FAST_DAYS
                ? FELL_FAST
                : FITS_TEST_BEFORE;
    }

    /** Both ranges overlap. */
    private static boolean agree(Tested a, Tested b) {
        return a.capacityAh()
                        .subtract(b.capacityAh())
                        .abs()
                        .compareTo(a.capacityUncertaintyAh().add(b.capacityUncertaintyAh()))
                <= 0;
    }

    private static Finding about(Tested other, Tested newest, Code code) {
        return new Finding(
                code,
                other.evidence(),
                other.at(),
                days(other, newest),
                other.capacityAh(),
                other.capacityUncertaintyAh(),
                other.percent(),
                null);
    }

    private static int days(Tested before, Tested newest) {
        return days(before.at(), newest.at());
    }

    private static int days(Instant from, Instant until) {
        return (int) ChronoUnit.DAYS.between(Days.of(from), Days.of(until));
    }
}
