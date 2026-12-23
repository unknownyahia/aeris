package aeris.evidence.domain;

import static aeris.shared.ErrorCode.IMPORT_NOT_READABLE;

import aeris.evidence.api.EvidenceValue;
import aeris.evidence.api.Import.Dates;
import aeris.evidence.api.Import.Decimal;
import aeris.evidence.api.Import.Reading;
import aeris.evidence.domain.CsvTable.Row;
import aeris.evidence.domain.FileMoments.Moment;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.regex.Pattern;

/**
 * A simple table that anybody can make in Excel: one row for each test. With nothing but the numbers of batteries it is a list,
 * for somebody who begins with AERIS and has a hundred of them. docs/imports.md explains every column.
 */
public final class BenchCsv implements ImportAdapter {
    private static final String BATTERY = "battery";
    private static final String TESTED_AT = "tested_at";
    private static final String CAPACITY = "capacity_ah";
    private static final String UNCERTAINTY = "capacity_uncertainty_ah";
    private static final String RESISTANCE = "resistance_mohm";
    private static final String NOTE = "note";

    /** The first line tells Excel what stands between the values, because that depends on the country. */
    public static final String TEMPLATE =
            """
            sep=,
            battery,tested_at,capacity_ah,capacity_uncertainty_ah,energy_wh,current_a,cutoff_v,start_c,max_c,resistance_mohm,cycles,note
            EXAMPLE-1,2026-12-07 09:35,34.2,0.4,758.1,8.2,19.8,23.5,31,21.4,118,This row shows how it works. It stays out.
            """;

    private record Kind(String property, String unit) {}

    private static final Map<String, Kind> VALUES = new LinkedHashMap<>();

    static {
        VALUES.put(CAPACITY, new Kind("DISCHARGE_CAPACITY", "Ah"));
        VALUES.put("energy_wh", new Kind("DISCHARGE_ENERGY", "Wh"));
        VALUES.put("current_a", new Kind("DISCHARGE_CURRENT", "A"));
        VALUES.put("cutoff_v", new Kind("CUTOFF_VOLTAGE", "V"));
        VALUES.put("start_c", new Kind("TEMPERATURE_START", "degC"));
        VALUES.put("max_c", new Kind("TEMPERATURE_MAX", "degC"));
        VALUES.put(RESISTANCE, new Kind("PACK_RESISTANCE", "mOhm"));
        VALUES.put("cycles", new Kind("CYCLE_COUNT", "cycles"));
    }

    /** People write these for "not measured". */
    private static final Set<String> NOTHING =
            Set.of("", "-", "\u2013", "\u2014", "n/a", "na", "none");

    /** Excel turns a long number into this, and the last digits are gone for ever. */
    private static final Pattern SHORTENED = Pattern.compile("(?i)\\d([.,]\\d+)?e\\+\\d+");

    @Override
    public String name() {
        return "bench-csv";
    }

    @Override
    public String version() {
        return "1";
    }

    private static boolean known(String name) {
        return VALUES.containsKey(name)
                || Set.of(BATTERY, TESTED_AT, UNCERTAINTY, NOTE).contains(name);
    }

    @Override
    public Content read(String text, Reading how) {
        CsvTable table = CsvTable.of(text, BenchCsv::known);
        Map<String, Integer> columns = columns(table);
        boolean onlyBatteries = isList(columns);
        Reading clear = onlyBatteries ? how : clear(table, columns, how);
        return new Content(
                table.rows().stream()
                        .map(row -> new Test(row, table.names().size(), columns, clear).line())
                        .toList(),
                table.names().stream().filter(n -> !n.isEmpty() && !known(n)).distinct().toList(),
                clear,
                onlyBatteries);
    }

    private static boolean isList(Map<String, Integer> columns) {
        return !columns.containsKey(TESTED_AT)
                && columns.keySet().stream().noneMatch(VALUES::containsKey);
    }

    private static Map<String, Integer> columns(CsvTable table) {
        Map<String, Integer> columns = new HashMap<>();
        for (int i = 0; i < table.names().size(); i++) {
            String name = table.names().get(i);
            if (known(name) && columns.put(name, i) != null)
                throw CsvTable.unreadable(
                        "The headline has \"%s\" twice, so nobody can know which one counts."
                                .formatted(name));
        }
        List<String> missing = new ArrayList<>();
        if (!columns.containsKey(BATTERY)) missing.add(BATTERY);
        if (!missing.isEmpty() || !isList(columns)) {
            if (!columns.containsKey(TESTED_AT)) missing.add(TESTED_AT);
            if (!columns.containsKey(CAPACITY) && !columns.containsKey(RESISTANCE))
                missing.add(CAPACITY);
        }
        if (!missing.isEmpty())
            throw CsvTable.unreadable(
                    "The headline has no \"%s\". Take the template, or give your columns the same names."
                            .formatted(String.join("\" and no \"", missing)));
        return columns;
    }

    private static String cell(Row row, Integer column) {
        return column == null || column >= row.cells().size() ? "" : row.cells().get(column);
    }

    /** What the file does not say, and the person has not said either, becomes a question with an example. */
    private static Reading clear(CsvTable table, Map<String, Integer> columns, Reading how) {
        List<Integer> numbers =
                columns.entrySet().stream()
                        .filter(c ->
                                VALUES.containsKey(c.getKey()) || c.getKey().equals(UNCERTAINTY))
                        .map(Map.Entry::getValue)
                        .sorted()
                        .toList();
        List<Integer> days = List.of(columns.get(TESTED_AT));
        Decimal sign = how.decimal();
        if (sign == null) sign = agreed(table, numbers, FileNumbers::says);
        Dates order = how.dates();
        if (order == null) order = agreed(table, days, cell -> with(cell, Moment::says));

        List<Mistake> questions = new ArrayList<>();
        if (sign == null)
            example(table, numbers, FileNumbers::isOpen)
                    .map(e ->
                            question(
                                    "decimal",
                                    "\"%s\" in row %d can be %s or %s."
                                            .formatted(
                                                    e.cell(),
                                                    e.row(),
                                                    plain(e.cell(), Decimal.DOT),
                                                    plain(e.cell(), Decimal.COMMA))))
                    .ifPresent(questions::add);
        if (order == null)
            example(table, days, cell -> is(cell, Moment::isOpen))
                    .map(e ->
                            question(
                                    "dates",
                                    "\"%s\" in row %d can be two different days."
                                            .formatted(e.cell(), e.row())))
                    .ifPresent(questions::add);
        if (how.timeZone() == null)
            example(table, days, cell -> is(cell, m -> m.zone() == null))
                    .map(e ->
                            question(
                                    "timeZone",
                                    "\"%s\" in row %d does not say whose clock it is."
                                            .formatted(e.cell(), e.row())))
                    .ifPresent(questions::add);
        if (!questions.isEmpty()) throw Refusal.of(questions);
        return new Reading(how.timeZone(), sign, order, how.uncertaintyAh());
    }

    private static Mistake question(String field, String detail) {
        return new Mistake(field, IMPORT_NOT_READABLE, detail);
    }

    private static String plain(String cell, Decimal sign) {
        return FileNumbers.read(cell, sign).stripTrailingZeros().toPlainString();
    }

    private static <T> T with(String cell, Function<Moment, T> what) {
        Moment moment = FileMoments.of(cell);
        return moment == null ? null : what.apply(moment);
    }

    private static boolean is(String cell, Function<Moment, Boolean> what) {
        return Boolean.TRUE.equals(with(cell, what));
    }

    /** What the clear cells say, when all of them say the same. */
    private static <T> T agreed(CsvTable table, List<Integer> columns, Function<String, T> says) {
        T all = null;
        for (Row row : table.rows())
            for (int column : columns) {
                T one = says.apply(cell(row, column));
                if (one == null) continue;
                if (all != null && all != one) return null;
                all = one;
            }
        return all;
    }

    private record Example(int row, String cell) {}

    private static Optional<Example> example(
            CsvTable table, List<Integer> columns, Predicate<String> which) {
        for (Row row : table.rows())
            for (int column : columns)
                if (which.test(cell(row, column)))
                    return Optional.of(new Example(row.number(), cell(row, column)));
        return Optional.empty();
    }

    /** Reads one row and collects everything that is wrong with it. */
    private static final class Test {
        private final Row row;
        private final int width;
        private final Map<String, Integer> columns;
        private final Reading how;
        private final List<Mistake> mistakes = new ArrayList<>();

        Test(Row row, int width, Map<String, Integer> columns, Reading how) {
            this.row = row;
            this.width = width;
            this.columns = columns;
            this.how = how;
        }

        private String cell(String name) {
            return BenchCsv.cell(row, columns.get(name));
        }

        private void wrong(String column, String detail) {
            mistakes.add(new Mistake(column, IMPORT_NOT_READABLE, detail));
        }

        Line line() {
            // With a comma too many, every value behind it stands in the wrong column.
            if (row.cells().size() > width)
                wrong(
                        "row",
                        "This row has more values than the headline has names. Is there a comma inside a number? Then save the file with semicolons.");
            String battery = battery();
            Instant testedAt = isList(columns) ? null : testedAt();
            List<EvidenceValue> values = isList(columns) ? List.of() : values();
            String note = cell(NOTE);
            if (note.length() > 4000) wrong(NOTE, "This note is longer than 4,000 letters.");
            return new Line(
                    row.number(),
                    battery,
                    testedAt,
                    values,
                    note.isEmpty() ? null : note,
                    text(),
                    List.copyOf(mistakes));
        }

        private String battery() {
            String battery = cell(BATTERY);
            if (battery.isEmpty()) wrong(BATTERY, "This row does not say which battery it was.");
            else if (battery.toLowerCase(Locale.ROOT).startsWith("example"))
                wrong(BATTERY, "This is the example of the template. It stays out.");
            else if (SHORTENED.matcher(battery).matches())
                wrong(
                        BATTERY,
                        "Excel has shortened this number, and its last digits are gone. Format the column as text and enter the number again.");
            else if (battery.length() > 128) wrong(BATTERY, "This is too long for a number.");
            return battery;
        }

        private Instant testedAt() {
            String text = cell(TESTED_AT);
            Moment moment = FileMoments.of(text);
            if (moment == null) {
                wrong(
                        TESTED_AT,
                        text.isEmpty()
                                ? "This row does not say when the test was."
                                : "\"%s\" is no day. Write it like 2026-12-07 09:35."
                                        .formatted(shorter(text)));
                return null;
            }
            LocalDateTime clock = moment.read(how.dates());
            return moment.zone() != null
                    ? clock.toInstant(moment.zone())
                    : clock.atZone(how.timeZone()).toInstant();
        }

        private List<EvidenceValue> values() {
            List<EvidenceValue> values = new ArrayList<>();
            VALUES.forEach((column, kind) -> {
                BigDecimal value = number(column);
                if (value != null)
                    values.add(
                            new EvidenceValue(
                                    kind.property(), value, kind.unit(), uncertainty(column)));
            });
            if (isNothing(cell(CAPACITY)) && isNothing(cell(RESISTANCE)))
                wrong(CAPACITY, "There is no capacity and no resistance in this row.");
            return List.copyOf(values);
        }

        /** Nobody measures without any error, so a 0 means that nobody has said it. */
        private BigDecimal uncertainty(String column) {
            if (!column.equals(CAPACITY)) return null;
            BigDecimal own = number(UNCERTAINTY);
            if (own != null && own.signum() < 0)
                wrong(UNCERTAINTY, "Write plus or minus without a sign, for example 0.4.");
            return own != null && own.signum() != 0 ? own : how.uncertaintyAh();
        }

        private BigDecimal number(String column) {
            String text = cell(column);
            if (isNothing(text)) return null;
            BigDecimal value = FileNumbers.read(text, how.decimal());
            if (value == null)
                wrong(column, "\"%s\" in %s is no number.".formatted(shorter(text), column));
            return value;
        }

        private static boolean isNothing(String text) {
            return NOTHING.contains(text.toLowerCase(Locale.ROOT));
        }

        private String text() {
            String battery = cell(BATTERY);
            return shorter(
                    battery.isEmpty()
                            ? String.join(
                                    ", ", row.cells().stream().filter(c -> !c.isEmpty()).toList())
                            : battery);
        }

        private static String shorter(String text) {
            return text.length() <= 80 ? text : text.substring(0, 79) + "\u2026";
        }
    }
}
