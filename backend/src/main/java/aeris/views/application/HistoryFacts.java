package aeris.views.application;

import aeris.shared.Days;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;

/** The words and numbers of one line of a history, as the database gives them, before they become a sentence. */
record HistoryFacts(Map<String, Object> all) {
    boolean has(String name) {
        return all.get(name) != null;
    }

    boolean is(String name) {
        return "true".equals(text(name));
    }

    String text(String name) {
        Object value = all.get(name);
        return value == null ? "" : value.toString().strip();
    }

    /** What somebody typed, without the full stop at its end: the sentence around it has its own. */
    String said(String name) {
        return text(name).replaceAll("[.\\s]+$", "");
    }

    /** "34.0" or "0.25": with one digit at least, and never with more than three. */
    String number(String name) {
        BigDecimal value = new BigDecimal(text(name));
        return value.setScale(
                        Math.min(Math.max(value.stripTrailingZeros().scale(), 1), 3),
                        RoundingMode.HALF_UP)
                .toPlainString();
    }

    long whole(String name) {
        return new BigDecimal(text(name)).setScale(0, RoundingMode.HALF_UP).longValue();
    }

    LocalDate day(String name) {
        return Days.of(Instant.parse(text(name)));
    }

    /** "34.0 ± 0.4 Ah" */
    String measured() {
        return number("value")
                + (has("uncertainty") ? " ± " + number("uncertainty") : "")
                + " "
                + text("unit").replace("mOhm", "mΩ");
    }

    /** A fact about a battery that a person changed. Nothing before means: nobody had said it. */
    record Change(String name, String before, String now) {}

    List<Change> changes() {
        if (!(all.get("changes") instanceof Map<?, ?> changes)) return List.of();
        return Stream.of(
                        "manufactured_month",
                        "manufactured_place",
                        "batch_code",
                        "first_used_on",
                        "eu_status")
                .filter(name -> changes.get(name) instanceof List<?>)
                .map(name -> {
                    List<?> pair = (List<?>) changes.get(name);
                    return new Change(name, words(pair.get(0)), words(pair.get(1)));
                })
                // Every battery starts as "original". That is no news.
                .filter(c -> c.before() != null || !"ORIGINAL".equals(c.now()))
                .toList();
    }

    private static String words(Object value) {
        return value == null ? null : value.toString();
    }
}
