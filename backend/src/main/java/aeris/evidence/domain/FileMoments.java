package aeris.evidence.domain;

import aeris.evidence.api.Import.Dates;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Days and times in a file. "07.12.2026" and "2026-12-07" are clear, and "13/12/2026" too. "07/12/2026" is 7 December in
 * Doha and 12 July in Dallas, so the other days of the file decide, and if they do not, a person.
 */
public final class FileMoments {
    /**
     * What a cell can mean. Only one of the two is there when the other is no day at all.
     *
     * @param zone the file says itself how far this clock is from Greenwich
     */
    public record Moment(LocalDateTime dayFirst, LocalDateTime monthFirst, ZoneOffset zone) {
        /** Which order this cell proves, or nothing when it proves none. */
        public Dates says() {
            if (dayFirst == null) return Dates.MONTH_FIRST;
            return monthFirst == null ? Dates.DAY_FIRST : null;
        }

        public boolean isOpen() {
            return dayFirst != null && monthFirst != null && !dayFirst.equals(monthFirst);
        }

        public LocalDateTime read(Dates order) {
            if (dayFirst == null) return monthFirst;
            return monthFirst == null || order != Dates.MONTH_FIRST ? dayFirst : monthFirst;
        }
    }

    private static final Pattern YEAR_FIRST =
            Pattern.compile("(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})(.*)");
    private static final Pattern YEAR_LAST =
            Pattern.compile("(\\d{1,2})([-/.])(\\d{1,2})\\2(\\d{4}|\\d{2})(.*)");
    private static final Pattern WITH_NAME =
            Pattern.compile("(\\d{1,2})[ .-]*([A-Za-z]{3,9})[ .,-]*(\\d{4})(.*)");
    private static final Pattern NAME_FIRST =
            Pattern.compile("([A-Za-z]{3,9})\\.? +(\\d{1,2}),? +(\\d{4})(.*)");
    private static final Pattern TIME =
            Pattern.compile(
                    "[T ,]*(?:(\\d{1,2}):(\\d{2})(?::(\\d{2})(?:[.,]\\d{1,9})?)? ?([AaPp][Mm])?)? ?(Z|UTC|GMT|[+-]\\d{2}:?\\d{2}|[+-]\\d{2})?");
    private static final List<String> MONTHS =
            List.of(
                    "jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov",
                    "dec");

    /** Day 0 of Excel, which believes that there was a 29 February 1900. */
    private static final LocalDate EXCEL = LocalDate.of(1899, 12, 30);

    private static final BigDecimal SECONDS = BigDecimal.valueOf(86_400);

    private FileMoments() {}

    /** Nothing when it is no day. A day without a time begins at midnight. */
    public static Moment of(String cell) {
        String text = cell.strip().replaceAll("[\u00A0\u202F]", " ");
        Matcher m = YEAR_FIRST.matcher(text);
        if (m.matches()) return clear(day(m.group(1), m.group(2), m.group(3)), m.group(4));
        m = YEAR_LAST.matcher(text);
        if (m.matches()) {
            String year = m.group(4).length() == 2 ? "20" + m.group(4) : m.group(4);
            LocalDate dayFirst = day(year, m.group(3), m.group(1));
            // Nobody writes 12.07.2026 for 7 December. With points, the day stands first.
            LocalDate monthFirst =
                    m.group(2).equals(".") ? null : day(year, m.group(1), m.group(3));
            return with(dayFirst, monthFirst, m.group(5));
        }
        m = WITH_NAME.matcher(text);
        if (m.matches()) return clear(day(m.group(3), month(m.group(2)), m.group(1)), m.group(4));
        m = NAME_FIRST.matcher(text);
        if (m.matches()) return clear(day(m.group(3), month(m.group(1)), m.group(2)), m.group(4));
        return excel(text);
    }

    /** Excel saves a day as a number when the column was not made for days: 46363.4 is 7 December 2026, 9:36. */
    private static Moment excel(String text) {
        BigDecimal days = FileNumbers.isOpen(text) ? null : FileNumbers.read(text, null);
        if (days == null
                || days.compareTo(BigDecimal.valueOf(20_000)) < 0
                || days.compareTo(BigDecimal.valueOf(80_000)) > 0) return null;
        long whole = days.longValue();
        long seconds =
                days.subtract(BigDecimal.valueOf(whole))
                        .multiply(SECONDS)
                        .setScale(0, RoundingMode.HALF_UP)
                        .longValue();
        LocalDateTime moment = EXCEL.plusDays(whole).atStartOfDay().plusSeconds(seconds);
        return new Moment(moment, moment, null);
    }

    private static Moment clear(LocalDate day, String rest) {
        return with(day, day, rest);
    }

    private static Moment with(LocalDate dayFirst, LocalDate monthFirst, String rest) {
        Matcher m = TIME.matcher(rest);
        if (dayFirst == null && monthFirst == null || !m.matches()) return null;
        LocalTime time = time(m);
        if (time == null) return null;
        return new Moment(
                dayFirst == null ? null : dayFirst.atTime(time),
                monthFirst == null ? null : monthFirst.atTime(time),
                zone(m.group(5)));
    }

    private static LocalTime time(Matcher m) {
        if (m.group(1) == null) return LocalTime.MIDNIGHT;
        int hour = Integer.parseInt(m.group(1));
        String half = m.group(4);
        if (half != null) {
            if (hour < 1 || hour > 12) return null;
            hour = hour % 12 + (half.equalsIgnoreCase("pm") ? 12 : 0);
        }
        int second = m.group(3) == null ? 0 : Integer.parseInt(m.group(3));
        try {
            return LocalTime.of(hour, Integer.parseInt(m.group(2)), second);
        } catch (DateTimeException no) {
            return null;
        }
    }

    private static ZoneOffset zone(String text) {
        if (text == null) return null;
        if (!text.startsWith("+") && !text.startsWith("-")) return ZoneOffset.UTC;
        try {
            return ZoneOffset.of(text);
        } catch (DateTimeException no) {
            return null;
        }
    }

    private static LocalDate day(String year, String month, String day) {
        try {
            return LocalDate.of(
                    Integer.parseInt(year), Integer.parseInt(month), Integer.parseInt(day));
        } catch (DateTimeException no) {
            return null;
        }
    }

    private static String month(String name) {
        String first = name.substring(0, 3).toLowerCase(Locale.ROOT);
        return String.valueOf(MONTHS.indexOf(first) + 1);
    }
}
