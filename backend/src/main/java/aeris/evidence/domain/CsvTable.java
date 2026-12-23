package aeris.evidence.domain;

import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Predicate;

/**
 * A table as Excel and testers write it: values between commas, semicolons or tabs, some of them in quotation marks. The
 * rows have the numbers that Excel shows, so somebody finds row 14 again.
 *
 * @param names the headline in small letters, so "Capacity (Ah)" is capacity_ah
 */
public record CsvTable(char separator, List<String> names, List<Row> rows) {
    public static final int MOST_ROWS = 10_000;

    private static final char[] SEPARATORS = {',', ';', '\t'};

    /** Empty rows are left out, and their numbers stay free. */
    public record Row(int number, List<String> cells) {}

    /** The file does not say what separates its values. It is the sign with which most of the known names appear. */
    public static CsvTable of(String text, Predicate<String> known) {
        char separator = separator(text, known);
        Reader reader = new Reader(text, separator);
        List<String> names = null;
        List<Row> rows = new ArrayList<>();
        for (Row row = reader.next(); row != null; row = reader.next()) {
            if (isEmpty(row) || names == null && isNote(row)) continue;
            if (names == null) names = row.cells().stream().map(CsvTable::name).toList();
            else if (rows.size() == MOST_ROWS)
                throw unreadable(
                        "This file has more than %,d rows. Make two files of it."
                                .formatted(MOST_ROWS));
            else rows.add(row);
        }
        if (names == null || rows.isEmpty())
            throw unreadable("There is a headline at most, and no row below it.");
        return new CsvTable(separator, names, rows);
    }

    private static char separator(String text, Predicate<String> known) {
        Character said = said(text);
        if (said != null) return said;
        char best = SEPARATORS[0];
        long most = -1;
        for (char sign : SEPARATORS) {
            Reader reader = new Reader(text, sign);
            Row first = reader.next();
            while (first != null && (isEmpty(first) || isNote(first))) first = reader.next();
            if (first == null) continue;
            long found = first.cells().stream().map(CsvTable::name).filter(known).count();
            if (found > most) {
                most = found;
                best = sign;
            }
        }
        return best;
    }

    /** Excel writes and hides a first line like "sep=;". */
    private static Character said(String text) {
        return text.length() > 5
                        && text.regionMatches(true, 0, "sep=", 0, 4)
                        && "\r\n".indexOf(text.charAt(5)) >= 0
                ? text.charAt(4)
                : null;
    }

    /** Google Sheets does not know that line, shows it, and saves it as a row. */
    private static boolean isNote(Row row) {
        return row.cells().getFirst().toLowerCase(Locale.ROOT).startsWith("sep=")
                && row.cells().stream().skip(1).allMatch(String::isEmpty);
    }

    private static boolean isEmpty(Row row) {
        return row.cells().stream().allMatch(String::isEmpty);
    }

    static String name(String cell) {
        return cell.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "_")
                .replaceAll("^_+|_+$", "");
    }

    static Refusal unreadable(String detail) {
        return Refusal.of(ErrorCode.IMPORT_NOT_READABLE, "file", detail);
    }

    /** Reads one row after the other. A line break inside quotation marks belongs to the value. */
    private static final class Reader {
        private final String text;
        private final char separator;
        private int at;
        private int number;

        Reader(String text, char separator) {
            this.text = text;
            this.separator = separator;
            if (said(text) != null) {
                at = 5;
                lineEnd();
            }
        }

        Row next() {
            if (at >= text.length()) return null;
            number++;
            List<String> cells = new ArrayList<>();
            while (true) {
                cells.add(cell());
                if (at < text.length() && text.charAt(at) == separator) {
                    at++;
                    continue;
                }
                lineEnd();
                return new Row(number, List.copyOf(cells));
            }
        }

        private String cell() {
            int start = at;
            while (at < text.length() && (text.charAt(at) == ' ' || text.charAt(at) == '\u00A0'))
                at++;
            if (at < text.length() && text.charAt(at) == '"') return quoted();
            at = start;
            while (at < text.length() && !ends(text.charAt(at))) at++;
            return text.substring(start, at).strip();
        }

        private boolean ends(char sign) {
            return sign == separator || sign == '\n' || sign == '\r';
        }

        private String quoted() {
            StringBuilder value = new StringBuilder();
            at++;
            while (at < text.length()) {
                char sign = text.charAt(at++);
                if (sign != '"') value.append(sign);
                else if (at < text.length() && text.charAt(at) == '"') {
                    value.append('"');
                    at++;
                } else {
                    while (at < text.length() && !ends(text.charAt(at))) at++;
                    return value.toString().strip();
                }
            }
            throw unreadable(
                    "In row %d a quotation mark opens and never closes.".formatted(number));
        }

        private void lineEnd() {
            if (at < text.length() && text.charAt(at) == '\r') at++;
            if (at < text.length() && text.charAt(at) == '\n') at++;
        }
    }
}
