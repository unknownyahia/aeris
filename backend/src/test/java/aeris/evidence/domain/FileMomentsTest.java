package aeris.evidence.domain;

import static org.junit.jupiter.api.Assertions.*;

import aeris.evidence.api.Import.Dates;
import aeris.evidence.domain.FileMoments.Moment;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;

class FileMomentsTest {
    private static final LocalDateTime THEN = LocalDateTime.parse("2026-12-07T09:35:00");

    @Test
    void clearDaysAreReadInEveryHabit() {
        for (String cell :
                List.of(
                        "2026-12-07 09:35",
                        "2026-12-07T09:35:00",
                        "2026/12/7 9:35",
                        "07.12.2026 09:35",
                        "7.12.26 9:35",
                        "07-Dec-2026 09:35",
                        "7 December 2026, 9:35 AM",
                        "Dec 7, 2026 9:35 am",
                        "2026-12-07 09:35:00.000")) {
            Moment moment = FileMoments.of(cell);
            assertNotNull(moment, cell);
            assertFalse(moment.isOpen(), cell);
            assertEquals(THEN, moment.read(null), cell);
            assertNull(moment.zone(), cell);
        }
        assertEquals(THEN.withSecond(12), FileMoments.of("2026-12-07 09:35:12").read(null));
        assertEquals(THEN.plusHours(12), FileMoments.of("2026-12-07 9:35 PM").read(null));
        assertEquals(
                LocalDateTime.parse("2026-12-07T00:35:00"),
                FileMoments.of("2026-12-07 12:35 AM").read(null));
    }

    @Test
    void aDayAloneBeginsAtMidnight() {
        assertEquals(
                LocalDateTime.parse("2026-12-07T00:00:00"),
                FileMoments.of("2026-12-07").read(null));
    }

    @Test
    void aFileCanSayWhoseClockItWas() {
        assertEquals(ZoneOffset.UTC, FileMoments.of("2026-12-07T06:35:00Z").zone());
        assertEquals(ZoneOffset.ofHours(3), FileMoments.of("2026-12-07T09:35:00+03:00").zone());
        assertEquals(ZoneOffset.ofHours(3), FileMoments.of("2026-12-07 09:35 +0300").zone());
    }

    @Test
    void theDayAndTheMonthCanChangePlaces() {
        Moment open = FileMoments.of("07/12/2026 09:35");
        assertTrue(open.isOpen());
        assertNull(open.says());
        assertEquals(THEN, open.read(Dates.DAY_FIRST));
        assertEquals(THEN.withMonth(7).withDayOfMonth(12), open.read(Dates.MONTH_FIRST));

        assertEquals(Dates.DAY_FIRST, FileMoments.of("13/12/2026").says());
        assertEquals(Dates.MONTH_FIRST, FileMoments.of("12/13/2026").says());
        assertEquals(Dates.DAY_FIRST, FileMoments.of("07.12.2026").says());
        Moment same = FileMoments.of("05/05/2026");
        assertFalse(same.isOpen(), "5 May, however you read it");
        assertNull(same.says());
    }

    /** Excel saves a day like this when the column was not made for days. */
    @Test
    void aDayCanBeANumber() {
        assertEquals(
                LocalDateTime.parse("2026-12-07T00:00:00"), FileMoments.of("46363").read(null));
        assertEquals(
                LocalDateTime.parse("2026-12-07T09:36:00"), FileMoments.of("46363.4").read(null));
        assertEquals(THEN, FileMoments.of("46363,3993055556").read(null), "with a comma");
        assertNull(FileMoments.of("34.2"), "too small for a day of our time");
        assertNull(FileMoments.of("46.363"), "nobody can know");
    }

    @Test
    void whatIsNoDayStaysOne() {
        for (String cell :
                List.of(
                        "",
                        "yesterday",
                        "2026-13-07",
                        "2026-02-30",
                        "31/31/2026",
                        "31.04.2026",
                        "2026-12-07 25:00",
                        "2026-12-07 13:00 PM",
                        "7 Foo 2026",
                        "12/2026",
                        "2026-12-07 morning")) assertNull(FileMoments.of(cell), cell);
    }
}
