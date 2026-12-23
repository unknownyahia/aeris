package aeris.shared;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.List;
import java.util.function.Function;

/** One page of a list. `next` leads to the following page, or is empty at the end. */
public record Page<T>(List<T> items, String next) {
    private static final String BETWEEN = "\u001f";

    /**
     * Builds a page from one row more than was asked for. `key` names the values the list is sorted by,
     * so the next page starts exactly after the last row, even when rows were added meanwhile.
     */
    public static <T> Page<T> of(List<T> rows, int limit, Function<T, List<Object>> key) {
        if (rows.size() <= limit) return new Page<>(rows, null);
        List<T> items = rows.subList(0, limit);
        return new Page<>(List.copyOf(items), cursor(key.apply(items.getLast())));
    }

    /** What the next question needs to go on after these values. */
    public static String cursor(List<Object> values) {
        List<String> last =
                values.stream().map(value -> value == null ? "" : value.toString()).toList();
        return Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString(String.join(BETWEEN, last).getBytes(StandardCharsets.UTF_8));
    }

    /** The values inside a cursor, or nothing for the first page. */
    public static List<String> after(String cursor, int values) {
        if (cursor == null || cursor.isBlank()) return null;
        try {
            List<String> parts =
                    List.of(
                            new String(
                                            Base64.getUrlDecoder().decode(cursor),
                                            StandardCharsets.UTF_8)
                                    .split(BETWEEN, -1));
            if (parts.size() == values) return parts;
        } catch (IllegalArgumentException notOurs) {
            // falls through to the same answer
        }
        throw Refusal.of(
                ErrorCode.BAD_REQUEST, "cursor", "Use the value of `next` as it was given.");
    }
}
