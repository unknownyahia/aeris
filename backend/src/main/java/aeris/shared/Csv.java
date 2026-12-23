package aeris.shared;

import java.math.BigDecimal;

/**
 * A table that Excel opens with a double click. Words that a person typed never become a formula there: a reason that
 * begins with "=" would otherwise be calculated on the computer of whoever opens the file.
 */
public final class Csv {
    /** Tells Excel that the letters are UTF-8. */
    private static final String MARK = "\uFEFF";

    private final StringBuilder text = new StringBuilder(MARK);

    public Csv row(Object... cells) {
        for (int i = 0; i < cells.length; i++) {
            if (i > 0) text.append(',');
            text.append(cell(cells[i]));
        }
        text.append("\r\n");
        return this;
    }

    private static String cell(Object value) {
        return switch (value) {
            case null -> "";
            case BigDecimal number -> number.toPlainString();
            case Number number -> number.toString();
            default -> words(value.toString());
        };
    }

    private static String words(String words) {
        String safe = words.matches("(?s)[\\s]*[=+\\-@].*") ? "'" + words : words;
        return safe.matches("(?s).*[\",\\r\\n].*") ? '"' + safe.replace("\"", "\"\"") + '"' : safe;
    }

    @Override
    public String toString() {
        return text.toString();
    }
}
