package aeris.evidence.application;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.regex.Pattern;

/**
 * A table with results to try, for the batteries of the demo. It has mistakes as they happen to people: a value in mAh, a
 * letter O instead of a zero, the same row twice. `{3}` in the file is the day three days ago, so the table is never old.
 */
final class DemoTable {
    private static final String FILE = "/db/demo/results-of-bench-1.csv";
    private static final Pattern DAYS_AGO = Pattern.compile("\\{(\\d+)}");

    private DemoTable() {}

    static String of(LocalDate today) {
        try (InputStream file = DemoTable.class.getResourceAsStream(FILE)) {
            String text = new String(file.readAllBytes(), StandardCharsets.UTF_8);
            return DAYS_AGO.matcher(text)
                    .replaceAll(day -> today.minusDays(Long.parseLong(day.group(1))).toString());
        } catch (IOException unreadable) {
            throw new UncheckedIOException(unreadable);
        }
    }
}
