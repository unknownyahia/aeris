package aeris.evidence.application;

import aeris.evidence.api.Basis;
import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.EvidenceValue;
import aeris.evidence.internal.TestLines;
import aeris.evidence.internal.TestLines.Property;
import aeris.evidence.internal.TestLines.TestLine;
import aeris.identity.api.Access;
import aeris.identity.api.Permission;
import aeris.shared.Csv;
import aeris.shared.Days;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * All tests of a period as a table for Excel: one line for each test, one column for each value that somebody measured. Wrong
 * tests are in it too, and say so.
 */
@Service
public class TestTable {
    /** More does not help anybody in Excel, and the server would need a lot of memory for it. */
    private static final int MOST = 50_000;

    private static final Map<EvidenceKind, String> KINDS =
            Map.of(
                    EvidenceKind.CAPACITY_TEST, "Capacity test",
                    EvidenceKind.RESISTANCE_TEST, "Resistance test",
                    EvidenceKind.INSPECTION, "Inspection",
                    EvidenceKind.MAKER_DATA, "Data of the maker",
                    EvidenceKind.FLIGHT_SUMMARY, "Flight");
    private static final Map<Basis, String> BASES =
            Map.of(
                    Basis.MEASURED, "Measured",
                    Basis.ESTIMATED, "Estimated",
                    Basis.DECLARED, "Stated, not measured",
                    Basis.SIMULATED, "Simulated");

    private final Access access;
    private final TestLines lines;

    TestTable(Access access, TestLines lines) {
        this.access = access;
        this.lines = lines;
    }

    /** Both days are in it. Without them, it is this year until today. */
    @Transactional(readOnly = true)
    public String of(LocalDate from, LocalDate until) {
        access.require(Permission.EXPORT);
        LocalDate last = until == null ? LocalDate.now(Days.ZONE) : until;
        LocalDate first = from == null ? last.withDayOfYear(1) : from;
        if (first.isAfter(last))
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST, "until", "The last day lies before the first one.");
        List<TestLine> tests =
                lines.between(
                        first.atStartOfDay(Days.ZONE).toInstant(),
                        last.plusDays(1).atStartOfDay(Days.ZONE).toInstant(),
                        MOST + 1);
        if (tests.size() > MOST)
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST,
                    "until",
                    "These are more than %,d tests. Choose a shorter period.".formatted(MOST));
        return table(tests);
    }

    private String table(List<TestLine> tests) {
        Set<String> used = new HashSet<>();
        Set<String> exact = new HashSet<>();
        for (TestLine test : tests)
            for (EvidenceValue value : test.values()) {
                used.add(value.property());
                if (value.uncertainty() != null) exact.add(value.property());
            }
        List<Property> columns =
                lines.properties().stream().filter(p -> used.contains(p.code())).toList();
        List<Object> head =
                new ArrayList<>(
                        List.of(
                                "Tested on",
                                "Battery",
                                "Serial number",
                                "Model",
                                "Kind",
                                "How it is known"));
        for (Property column : columns) {
            head.add(column.name() + " (" + column.unit() + ")");
            if (exact.contains(column.code())) head.add("Plus or minus (" + column.unit() + ")");
        }
        head.addAll(
                List.of(
                        "In drone",
                        "Device",
                        "Protocol",
                        "Tested by",
                        "Organisation",
                        "Note",
                        "Does it count?",
                        "Why not",
                        "Number of the test"));
        Csv table = new Csv().row(head.toArray());
        for (TestLine test : tests) table.row(line(test, columns, exact));
        return table.toString();
    }

    private static Object[] line(TestLine test, List<Property> columns, Set<String> exact) {
        List<Object> cells = new ArrayList<>();
        cells.add(Days.of(test.observedAt()));
        cells.add(test.part());
        cells.add(test.serialNumber());
        cells.add(test.model());
        cells.add(KINDS.get(test.kind()));
        cells.add(BASES.get(test.basis()));
        for (Property column : columns) {
            EvidenceValue value =
                    test.values().stream()
                            .filter(v -> v.property().equals(column.code()))
                            .findFirst()
                            .orElse(null);
            cells.add(value == null ? null : value.value());
            if (exact.contains(column.code()))
                cells.add(value == null ? null : value.uncertainty());
        }
        cells.add(test.drone());
        cells.add(test.device());
        cells.add(test.protocol());
        cells.add(test.person());
        cells.add(test.organisation());
        cells.add(test.note());
        boolean counts = test.takenBack() == null && test.correctedBy() == null;
        cells.add(counts ? "Yes" : "No");
        cells.add(
                counts
                        ? null
                        : test.takenBack() != null
                                ? "Taken back: " + test.takenBack()
                                : "Corrected by " + test.correctedBy());
        cells.add(test.id());
        return cells.toArray();
    }
}
