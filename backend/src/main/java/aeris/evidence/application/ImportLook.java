package aeris.evidence.application;

import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.EvidenceValue;
import aeris.evidence.api.Import;
import aeris.evidence.api.Import.Battery;
import aeris.evidence.api.Import.Result;
import aeris.evidence.api.Import.Unknown;
import aeris.evidence.api.NewEvidence;
import aeris.evidence.api.Place;
import aeris.evidence.application.FileService.Opened;
import aeris.evidence.application.TestWriter.Checked;
import aeris.evidence.application.TestWriter.Sent;
import aeris.evidence.domain.BenchCsv;
import aeris.evidence.domain.EvidenceCheck;
import aeris.evidence.domain.EvidenceCheck.Before;
import aeris.evidence.domain.EvidenceCheck.Context;
import aeris.evidence.domain.ImportAdapter;
import aeris.evidence.domain.ImportAdapter.Content;
import aeris.evidence.domain.ImportAdapter.Line;
import aeris.evidence.domain.Sender;
import aeris.evidence.domain.TextFile;
import aeris.evidence.internal.EvidenceContext;
import aeris.evidence.internal.ImportStore;
import aeris.evidence.internal.ImportStore.File;
import aeris.evidence.internal.ImportStore.FromRow;
import aeris.evidence.internal.ImportStore.Key;
import aeris.evidence.internal.ImportStore.Known;
import aeris.evidence.internal.ImportStore.Refused;
import aeris.parts.api.PartFacts;
import aeris.parts.api.Parts;
import aeris.parts.api.Parts.Called;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.file.Files;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.stereotype.Component;

/**
 * Says for every row of a file what becomes of it: a new test, one that AERIS knows already, or a refusal with its reason. It
 * works everything out anew each time and stores nothing, so a preview is never older than the moment.
 */
@Component
class ImportLook {
    /** Ten thousand rows with everything in them. */
    private static final int LARGEST = 5 * 1024 * 1024;

    /** Every battery of a file is held until all its tests are stored, and PostgreSQL can hold only so many things. */
    static final int MOST_BATTERIES = 2000;

    /** The files that AERIS can read. A new tester brings one more. */
    private static final Map<String, ImportAdapter> ADAPTERS = Map.of("bench-csv", new BenchCsv());

    /** What the database keeps of a number. */
    private static final int DIGITS = 8;

    /**
     * @param code only for a row that is refused
     * @param test for ADD: checked, and ready to be stored
     * @param part nothing when nobody knows the battery
     * @param known the test that is known already
     */
    record Row(
            Line line,
            Result result,
            PartFacts part,
            Checked test,
            UUID known,
            ErrorCode code,
            String detail) {}

    /** @param unknown for each number that AERIS does not know, in how many rows it stands */
    record Looked(Content content, List<Row> rows, Map<String, Integer> unknown) {}

    private final FileService files;
    private final Parts parts;
    private final EvidenceContext context;
    private final ImportStore store;
    private final TestWriter tests;

    ImportLook(
            FileService files,
            Parts parts,
            EvidenceContext context,
            ImportStore store,
            TestWriter tests) {
        this.files = files;
        this.parts = parts;
        this.context = context;
        this.store = store;
        this.tests = tests;
    }

    static ImportAdapter adapter(String name) {
        ImportAdapter adapter = ADAPTERS.get(name);
        if (adapter == null)
            throw Refusal.of(
                    ErrorCode.IMPORT_NOT_READABLE,
                    "adapter",
                    "AERIS can read these files: %s."
                            .formatted(String.join(", ", ADAPTERS.keySet())));
        return adapter;
    }

    Content read(File one) {
        Opened file = files.open(one.content(), false);
        if (!"text/csv".equals(file.mediaType()))
            throw unreadable(
                    "This is no table. In Excel, save it as \"CSV UTF-8\" and choose that file.");
        if (file.file().sizeBytes() > LARGEST)
            throw unreadable("This file is larger than 5 MB. Make two files of it.");
        try {
            String text = TextFile.read(Files.readAllBytes(file.path())).orElseThrow();
            return adapter(one.adapter()).read(text, one.reading());
        } catch (IOException problem) {
            throw new UncheckedIOException("A file could not be read", problem);
        }
    }

    private static Refusal unreadable(String detail) {
        return Refusal.of(ErrorCode.IMPORT_NOT_READABLE, "file", detail);
    }

    /** @param toStore the batteries stay as they are until the transaction is finished */
    Looked at(File one, boolean toStore) {
        Content content = read(one);
        Set<String> names =
                content.lines().stream()
                        .filter(line -> line.mistakes().isEmpty())
                        .map(Line::battery)
                        .collect(Collectors.toSet());
        if (names.size() > MOST_BATTERIES)
            throw unreadable(
                    "This file has tests of more than %,d batteries. Make two files of it."
                            .formatted(MOST_BATTERIES));
        Map<String, List<Called>> called = parts.called(names);
        List<UUID> found =
                called.values().stream()
                        .filter(all -> all.size() == 1 && all.getFirst().mayTest())
                        .map(all -> all.getFirst().id())
                        .distinct()
                        .toList();
        Map<UUID, PartFacts> facts = toStore ? parts.forTesting(found) : parts.get(found);
        Map<Key, List<Known>> known = store.known(one.source(), found);

        Map<String, Integer> unknown = new LinkedHashMap<>();
        Map<Key, Row> before = new HashMap<>();
        List<Row> rows = new ArrayList<>();
        for (Line line : content.lines()) {
            Row row = row(line, called.getOrDefault(line.battery(), List.of()), facts, known);
            if (row.code() == ErrorCode.NOT_FOUND) unknown.merge(line.battery(), 1, Integer::sum);
            if (row.result() == Result.ADD) {
                Row first = before.putIfAbsent(key(row.part().id(), line), row);
                if (first != null) row = twice(row, first);
            }
            rows.add(row);
        }
        return new Looked(content, check(one, rows), unknown);
    }

    private static Row row(
            Line line,
            List<Called> called,
            Map<UUID, PartFacts> facts,
            Map<Key, List<Known>> known) {
        if (!line.mistakes().isEmpty()) return refused(line, null, line.mistakes());
        if (called.isEmpty())
            return refused(
                    line, null, ErrorCode.NOT_FOUND, "AERIS knows no battery with this number.");
        if (called.size() > 1)
            return refused(
                    line,
                    null,
                    ErrorCode.NUMBER_ALREADY_USED,
                    "This number stands on more than one battery: %s. Write one of these codes into the file."
                            .formatted(
                                    called.stream()
                                            .map(Called::code)
                                            .collect(Collectors.joining(", "))));
        if (!called.getFirst().mayTest())
            return refused(
                    line,
                    null,
                    ErrorCode.PERMISSION_MISSING,
                    "Your organisation sees this battery, but it may not add tests to it.");
        PartFacts part = facts.get(called.getFirst().id());
        if (line.testedAt() == null)
            return new Row(line, Result.KNOWN, part, null, null, null, null);
        Row row = known(line, part, known.getOrDefault(key(part.id(), line), List.of()));
        return row != null ? row : new Row(line, Result.ADD, part, null, null, null, null);
    }

    /** What stands in the database about the same minute. */
    private static Row known(Line line, PartFacts part, List<Known> all) {
        BigDecimal value = value(line);
        Known same = null;
        Known other = null;
        for (Known one : all)
            if (one.value().compareTo(value) == 0)
                same = same != null && same.counts() ? same : one;
            else if (one.counts()) other = one;
        if (same != null)
            return new Row(
                    line,
                    Result.KNOWN,
                    part,
                    null,
                    same.id(),
                    null,
                    same.counts()
                            ? null
                            : same.takenBack() == null
                                    ? "Somebody has put this test right since."
                                    : "Somebody took this test back: %s"
                                            .formatted(same.takenBack()));
        if (other != null)
            return new Row(
                    line,
                    Result.REFUSED,
                    part,
                    null,
                    other.id(),
                    ErrorCode.ALREADY_EXISTS,
                    "For the same minute, this device has %s. If the file is right, correct that test."
                            .formatted(amount(line, other.value())));
        return null;
    }

    private static Row twice(Row row, Row first) {
        boolean same = value(row.line()).compareTo(value(first.line())) == 0;
        return new Row(
                row.line(),
                same ? Result.KNOWN : Result.REFUSED,
                row.part(),
                null,
                null,
                same ? null : ErrorCode.ALREADY_EXISTS,
                same
                        ? "The same as row %d.".formatted(first.line().number())
                        : "Row %d has %s for the same minute."
                                .formatted(
                                        first.line().number(),
                                        amount(first.line(), value(first.line()))));
    }

    /** All rows that are new so far go through the same check as a test from the form, and all at once. */
    private List<Row> check(File one, List<Row> rows) {
        List<Row> open = rows.stream().filter(r -> r.result() == Result.ADD).toList();
        if (open.isEmpty()) return rows;
        Map<UUID, PartFacts> facts =
                open.stream()
                        .map(Row::part)
                        .collect(Collectors.toMap(PartFacts::id, p -> p, (a, b) -> a));
        List<Checked> checked =
                tests.check(
                        facts,
                        open.stream()
                                .map(r ->
                                        new Sent(
                                                r.part().id(),
                                                "import %s %d"
                                                        .formatted(one.id(), r.line().number()),
                                                test(one, r.line())))
                                .toList(),
                        Sender.PERSON,
                        null);
        Map<Integer, Checked> ofRow = new HashMap<>();
        for (int i = 0; i < open.size(); i++)
            ofRow.put(open.get(i).line().number(), checked.get(i));
        return rows.stream()
                .map(row -> {
                    if (row.result() != Result.ADD) return row;
                    Checked test = ofRow.get(row.line().number());
                    return test.mistakes().isEmpty()
                            ? new Row(row.line(), Result.ADD, row.part(), test, null, null, null)
                            : refused(row.line(), row.part(), test.mistakes());
                })
                .toList();
    }

    /**
     * What is wrong with every row in the same way: the device, the protocol, or that nobody said how exact the device is. A
     * person can put that right in the form, so it is said there and not ten thousand times.
     */
    List<Mistake> ofTheForm(File one, Content content) {
        if (content.onlyBatteries()) return List.of();
        Context any =
                new Context(
                        Sender.PERSON,
                        context.source(one.source()).orElse(null),
                        false,
                        one.protocol() != null,
                        one.protocol() == null
                                ? null
                                : context.protocol(one.protocol()).orElse(null),
                        context.properties(),
                        "BATTERY",
                        context.now(),
                        null,
                        null,
                        Before.NOTHING);
        List<NewEvidence> all =
                content.lines().stream()
                        .filter(line -> line.mistakes().isEmpty())
                        .map(line -> test(one, line))
                        .toList();
        if (all.isEmpty()) all = List.of(nothing(one));
        return all.stream()
                .flatMap(test -> EvidenceCheck.mistakes(test, any).stream())
                .map(ImportLook::inTheForm)
                .filter(m -> Set.of("sourceId", "protocol", "uncertaintyAh").contains(m.field()))
                .distinct()
                .toList();
    }

    private static Mistake inTheForm(Mistake m) {
        return m.code() == ErrorCode.UNCERTAINTY_REQUIRED
                ? new Mistake("uncertaintyAh", m.code(), m.detail())
                : m;
    }

    /** Not one row can be read. The device can still be the wrong one. */
    private static NewEvidence nothing(File one) {
        return new NewEvidence(
                EvidenceKind.RESISTANCE_TEST,
                Place.ON_BENCH,
                Instant.EPOCH,
                one.source(),
                one.protocol(),
                List.of(),
                null,
                null,
                null);
    }

    /** After the confirmation: what came out of each row then, and not what would come out of it today. */
    List<Import.Row> asItWas(Import one, Looked looked) {
        Map<Integer, FromRow> added = store.added(one.id());
        Map<Integer, Refused> refused = store.refused(one.id());
        List<Import.Row> rows = new ArrayList<>();
        for (Row row : looked.rows()) {
            int number = row.line().number();
            FromRow from = added.get(number);
            Refused why = refused.get(number);
            Import.Row now = view(row);
            rows.add(
                    new Import.Row(
                            number,
                            from != null ? Result.ADD : why != null ? Result.REFUSED : Result.KNOWN,
                            now.text(),
                            from != null ? from.part() : now.part(),
                            now.observedAt(),
                            now.values(),
                            now.retentionPercent(),
                            Set.of(),
                            now.note(),
                            from != null ? from.test() : why != null ? null : now.evidenceId(),
                            why == null ? null : why.code(),
                            why == null ? null : why.detail()));
        }
        return rows;
    }

    /** Hints for numbers that somebody may have mistyped, so no battery is registered a second time. */
    List<Unknown> unknown(Looked looked) {
        Map<String, List<Called>> nearly = parts.nearly(looked.unknown().keySet());
        return looked.unknown().entrySet().stream()
                .map(u ->
                        new Unknown(
                                u.getKey(),
                                u.getValue(),
                                nearly.getOrDefault(u.getKey(), List.of()).stream()
                                        .limit(3)
                                        .map(p -> new Battery(p.id(), p.code()))
                                        .toList()))
                .toList();
    }

    static Import.Row view(Row row) {
        Line line = row.line();
        PartFacts part = row.part();
        return new Import.Row(
                line.number(),
                row.result(),
                line.text(),
                part == null ? null : new Battery(part.id(), part.code()),
                line.testedAt(),
                line.values(),
                retention(line, part),
                row.test() == null ? Set.of() : row.test().warnings(),
                line.note(),
                row.known(),
                row.code(),
                row.detail());
    }

    private static BigDecimal retention(Line line, PartFacts part) {
        BigDecimal capacity = capacity(line);
        return part == null || capacity == null || part.ratedCapacityAh() == null
                ? null
                : capacity.movePointRight(2)
                        .divide(part.ratedCapacityAh(), 1, RoundingMode.HALF_UP);
    }

    private static Row refused(Line line, PartFacts part, List<Mistake> mistakes) {
        return refused(
                line,
                part,
                mistakes.getFirst().code(),
                mistakes.stream().map(Mistake::detail).collect(Collectors.joining(" ")));
    }

    private static Row refused(Line line, PartFacts part, ErrorCode code, String detail) {
        return new Row(line, Result.REFUSED, part, null, null, code, detail);
    }

    /** One row is one test. When it has a capacity, the resistance goes along with it. */
    private static NewEvidence test(File one, Line line) {
        EvidenceKind kind = kind(line);
        return new NewEvidence(
                kind,
                Place.ON_BENCH,
                line.testedAt(),
                one.source(),
                kind == EvidenceKind.CAPACITY_TEST ? one.protocol() : null,
                line.values(),
                null,
                line.note(),
                null);
    }

    private static EvidenceKind kind(Line line) {
        return capacity(line) == null ? EvidenceKind.RESISTANCE_TEST : EvidenceKind.CAPACITY_TEST;
    }

    private static Key key(UUID part, Line line) {
        return Key.of(part, kind(line), line.testedAt());
    }

    /** What the test is about: the capacity, or the resistance when there is none. */
    private static BigDecimal value(Line line) {
        BigDecimal value = capacity(line);
        if (value == null) value = value(line, "PACK_RESISTANCE");
        return value.setScale(DIGITS, RoundingMode.HALF_UP);
    }

    private static String amount(Line line, BigDecimal value) {
        return value.stripTrailingZeros().toPlainString()
                + (capacity(line) == null ? " mOhm" : " Ah");
    }

    private static BigDecimal capacity(Line line) {
        return value(line, "DISCHARGE_CAPACITY");
    }

    private static BigDecimal value(Line line, String property) {
        for (EvidenceValue value : line.values())
            if (value.property().equals(property)) return value.value();
        return null;
    }
}
