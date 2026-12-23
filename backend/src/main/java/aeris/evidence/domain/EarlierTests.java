package aeris.evidence.domain;

import aeris.evidence.api.EvidenceValue;
import aeris.evidence.api.NewEvidence;
import aeris.evidence.domain.EvidenceCheck.Before;
import aeris.shared.Days;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Predicate;

/**
 * Tests that come together know each other. The second one of a battery sees the first, as if it had been stored by then,
 * whatever the order in the file.
 */
public final class EarlierTests {
    private final List<NewEvidence> tests;

    /** The tests of one part, the oldest first, by their place in the list. */
    private final Map<UUID, List<Integer>> ofPart = new HashMap<>();

    private EarlierTests(List<UUID> parts, List<NewEvidence> tests) {
        this.tests = tests;
        for (int i = 0; i < tests.size(); i++)
            ofPart.computeIfAbsent(parts.get(i), part -> new ArrayList<>()).add(i);
        ofPart.values().forEach(own -> own.sort(Comparator.comparing(this::at)));
    }

    /** @param stored for each test, what the database knows from before it */
    public static List<Before> of(List<UUID> parts, List<NewEvidence> tests, List<Before> stored) {
        EarlierTests all = new EarlierTests(parts, tests);
        Before[] known = stored.toArray(Before[]::new);
        for (List<Integer> own : all.ofPart.values())
            for (int n = 1; n < own.size(); n++)
                known[own.get(n)] = all.with(known[own.get(n)], own, n);
        return Arrays.asList(known);
    }

    private Before with(Before stored, List<Integer> own, int n) {
        NewEvidence test = tests.get(own.get(n));
        Predicate<NewEvidence> before = t -> t.observedAt().isBefore(test.observedAt());
        NewEvidence capacity =
                last(own, n, before.and(t -> value(t, EvidenceCheck.CAPACITY) != null));
        NewEvidence cycles = last(own, n, before.and(t -> value(t, EvidenceCheck.CYCLES) != null));
        NewEvidence sameDay =
                last(
                        own,
                        n,
                        t ->
                                t.kind() == test.kind()
                                        && Days.of(t.observedAt())
                                                .equals(Days.of(test.observedAt())));
        boolean newerCapacity = capacity != null && isNewer(capacity, stored.capacityAt());
        boolean newerCycles = cycles != null && isNewer(cycles, stored.cyclesAt());
        EvidenceValue ah = newerCapacity ? value(capacity, EvidenceCheck.CAPACITY) : null;
        return new Before(
                newerCapacity ? ah.value() : stored.capacityAh(),
                newerCapacity ? ah.uncertainty() : stored.uncertaintyAh(),
                newerCapacity ? capacity.observedAt() : stored.capacityAt(),
                newerCycles ? value(cycles, EvidenceCheck.CYCLES).value() : stored.cycles(),
                newerCycles ? cycles.observedAt() : stored.cyclesAt(),
                stored.sameDay() || sameDay != null);
    }

    private NewEvidence last(List<Integer> own, int before, Predicate<NewEvidence> which) {
        for (int n = before - 1; n >= 0; n--) {
            NewEvidence test = tests.get(own.get(n));
            if (which.test(test)) return test;
        }
        return null;
    }

    private Instant at(int test) {
        return tests.get(test).observedAt();
    }

    private static boolean isNewer(NewEvidence test, Instant stored) {
        return stored == null || test.observedAt().isAfter(stored);
    }

    private static EvidenceValue value(NewEvidence test, String property) {
        for (EvidenceValue value : test.values())
            if (value.property().equals(property)) return value;
        return null;
    }
}
