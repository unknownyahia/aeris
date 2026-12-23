package aeris.evidence.domain;

import static org.junit.jupiter.api.Assertions.*;

import aeris.evidence.api.EvidenceValue;
import aeris.evidence.api.Import.Dates;
import aeris.evidence.api.Import.Decimal;
import aeris.evidence.api.Import.Reading;
import aeris.evidence.domain.ImportAdapter.Content;
import aeris.evidence.domain.ImportAdapter.Line;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import java.math.BigDecimal;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class BenchCsvTest {
    private static final Reading QATAR = new Reading(ZoneId.of("Asia/Qatar"), null, null, null);
    private static final String HEAD = "battery,tested_at,capacity_ah,cycles,note\n";

    private static Content read(String text) {
        return read(text, QATAR);
    }

    private static Content read(String text, Reading how) {
        return new BenchCsv().read(text, how);
    }

    private static Line only(String text) {
        List<Line> lines = read(text).lines();
        assertEquals(1, lines.size());
        return lines.getFirst();
    }

    private static String value(Line line, String property) {
        return line.values().stream()
                .filter(v -> v.property().equals(property))
                .map(v -> v.value().toPlainString())
                .findFirst()
                .orElse(null);
    }

    private static List<String> wrong(Line line) {
        return line.mistakes().stream().map(Mistake::field).toList();
    }

    private static List<String> questions(String text, Reading how) {
        return assertThrows(Refusal.class, () -> read(text, how)).mistakes().stream()
                .map(m -> m.field() + ": " + m.detail())
                .toList();
    }

    @Test
    void aSimpleRowIsReadWithItsUnits() {
        Line line = only(HEAD + "BAT-0142,2026-12-07 09:35,34.2,118,Warm at the end\n");
        assertEquals(2, line.number(), "as Excel counts");
        assertEquals("BAT-0142", line.battery());
        assertEquals(Instant.parse("2026-12-07T06:35:00Z"), line.testedAt());
        assertEquals("Warm at the end", line.note());
        assertEquals(
                List.of(
                        new EvidenceValue("DISCHARGE_CAPACITY", new BigDecimal("34.2"), "Ah", null),
                        new EvidenceValue("CYCLE_COUNT", new BigDecimal("118"), "cycles", null)),
                line.values());
        assertEquals(List.of(), line.mistakes());
    }

    @Test
    void theTemplateCanBeReadAndItsExampleStaysOut() {
        Content content = read(BenchCsv.TEMPLATE);
        assertEquals(List.of(), content.ignored(), "AERIS knows every name in it");
        Line example = content.lines().getFirst();
        assertEquals(List.of("battery"), wrong(example));
        assertEquals(8, example.values().size(), "every value can be read");
        assertEquals(new BigDecimal("0.4"), example.values().getFirst().uncertainty());
    }

    /** What Excel, LibreOffice, Google Sheets and people do to the same table. */
    @Test
    void theHabitsOfOtherProgramsChangeNothing() {
        String wanted = "2 BAT-0142 34.2 118 Warm, at the end";
        for (String text :
                List.of(
                        HEAD + "BAT-0142,07.12.2026 09:35,34.2,118,\"Warm, at the end\"\n",
                        "battery;tested_at;capacity_ah;cycles;note\r\nBAT-0142;07.12.2026 09:35;34,2;118;Warm, at the end\r\n",
                        "battery\ttested_at\tcapacity_ah\tcycles\tnote\nBAT-0142\t07.12.2026 09:35\t34.2\t118\tWarm, at the end",
                        "sep=;\r\nbattery;tested_at;capacity_ah;cycles;note\r\nBAT-0142;07.12.2026 09:35;34,2;118;Warm, at the end\r\n",
                        "Battery;Tested at;Capacity (Ah);CYCLES;Note;;\r\nBAT-0142;07.12.2026 09:35;34,2;118;Warm, at the end;;\r\n;;;;;;\r\n;;;;;;\r\n")) {
            Line line = only(text);
            assertEquals(
                    wanted,
                    "%d %s %s %s %s"
                            .formatted(
                                    line.number(),
                                    line.battery(),
                                    value(line, "DISCHARGE_CAPACITY"),
                                    value(line, "CYCLE_COUNT"),
                                    line.note()),
                    text);
            assertEquals(Instant.parse("2026-12-07T06:35:00Z"), line.testedAt(), text);
        }
        // Google Sheets shows that line as a row of its own, so everything below moves down.
        assertEquals(
                3, only("sep=;,,,,\n" + HEAD + "BAT-0142,2026-12-07 09:35,34.2,118,\n").number());
    }

    @Test
    void lettersOfOtherAlphabetsAndTheMarkOfExcelAreNoProblem() {
        String text = HEAD + "BAT-0142,2026-12-07,34.2,118,سخنت في النهاية\n";
        for (byte[] file :
                List.of(
                        ("\uFEFF" + text).getBytes(StandardCharsets.UTF_8),
                        text.getBytes(StandardCharsets.UTF_8),
                        ("\uFEFF" + text).getBytes(StandardCharsets.UTF_16LE)))
            assertEquals("سخنت في النهاية", only(TextFile.read(file).orElseThrow()).note());
        String german = HEAD + "BAT-0142,2026-12-07,34.2,118,Wärmer als üblich\n";
        assertEquals(
                "Wärmer als üblich",
                only(TextFile.read(german.getBytes(Charset.forName("windows-1252"))).orElseThrow())
                        .note());
    }

    @Test
    void rowsHaveTheNumbersThatExcelShows() {
        List<Line> lines =
                read("\n"
                                + HEAD
                                + "BAT-1,2026-12-07,34.2,1,\"two\nlines\"\n\n,,,,\nBAT-2,2026-12-07,34.3,2,\n")
                        .lines();
        assertEquals(List.of(3, 6), lines.stream().map(Line::number).toList());
        assertEquals("two\nlines", lines.getFirst().note());
    }

    @Test
    void namesThatAerisDoesNotKnowAreSaid() {
        Content content =
                read("battery,tested_at,capacity_ah,Operator,room\nBAT-1,2026-12-07,34.2,Sami,2\n");
        assertEquals(List.of("operator", "room"), content.ignored());
    }

    @Test
    void aFileWithoutTheImportantColumnsIsRefused() {
        for (String text :
                List.of(
                        "serial,date,ah\nBAT-1,2026-12-07,34.2\n",
                        "battery,capacity_ah\nBAT-1,34.2\n",
                        "battery,tested_at,current_a\nBAT-1,2026-12-07,8.2\n",
                        "battery,tested_at,capacity_ah,Capacity (Ah)\nBAT-1,2026-12-07,34.2,34.3\n",
                        HEAD,
                        HEAD + "\n\n",
                        HEAD + "BAT-1,2026-12-07,34.2,1,\"never closed\n"))
            assertThrows(Refusal.class, () -> read(text), text);
        Refusal refusal =
                assertThrows(Refusal.class, () -> read("serial,date,ah\nBAT-1,2026-12-07,34.2\n"));
        assertTrue(
                refusal.getMessage()
                        .contains("no \"battery\" and no \"tested_at\" and no \"capacity_ah\""),
                refusal.getMessage());
    }

    @Test
    void tenThousandRowsAreEnoughForOneFile() {
        String most =
                IntStream.range(0, CsvTable.MOST_ROWS)
                        .mapToObj(n -> "BAT-%d,2026-12-07,34.2,1,".formatted(n))
                        .collect(Collectors.joining("\n"));
        assertEquals(CsvTable.MOST_ROWS, read(HEAD + most).lines().size());
        assertThrows(
                Refusal.class, () -> read(HEAD + most + "\nBAT-X,2026-12-07,34.2,1,\n").lines());
    }

    @Test
    void everythingWrongWithARowIsSaidAtOnce() {
        Line line = only(HEAD + ",yesterday,abc,many,\n");
        assertEquals(List.of("battery", "tested_at", "capacity_ah", "cycles"), wrong(line));
        assertEquals("yesterday, abc, many", line.text(), "so somebody finds the row again");
        assertEquals(List.of("capacity_ah"), wrong(only(HEAD + "BAT-1,2026-12-07,,118,\n")));
        assertEquals(List.of("capacity_ah"), wrong(only(HEAD + "BAT-1,2026-12-07, - ,118,\n")));
    }

    @Test
    void aNumberThatExcelHasShortenedIsNeverGuessed() {
        Line line = only(HEAD + "8.82E+10,2026-12-07,34.2,118,\n");
        assertEquals(List.of("battery"), wrong(line));
        assertTrue(line.mistakes().getFirst().detail().contains("Excel has shortened"));
        // A serial number may have a letter E.
        assertEquals(List.of(), wrong(only(HEAD + "8E10,2026-12-07,34.2,118,\n")));
    }

    /** With a comma as decimal sign and between the values, 34,2 would become 34 Ah and 2 cycles. */
    @Test
    void aCommaTooManyMakesTheRowUnreadable() {
        Line line = only(HEAD + "BAT-1,2026-12-07,34,2,118,\n");
        assertTrue(wrong(line).contains("row"), wrong(line).toString());
    }

    @Test
    void theRestOfTheFileSaysWhatANumberMeans() {
        String open = "BAT-1,2026-12-07,34.250,1,\n";
        assertEquals(
                "34.250",
                value(
                        read(HEAD + open + "BAT-2,2026-12-07,34.2,1,\n").lines().getFirst(),
                        "DISCHARGE_CAPACITY"));
        Line semicolon =
                read("battery;tested_at;capacity_ah;energy_wh\nBAT-1;2026-12-07;34,25;1.234\n")
                        .lines()
                        .getFirst();
        assertEquals("34.25", value(semicolon, "DISCHARGE_CAPACITY"));
        assertEquals("1234", value(semicolon, "DISCHARGE_ENERGY"));
    }

    @Test
    void whatCanBeTwoNumbersIsAsked() {
        String text = HEAD + "BAT-1,2026-12-07,34.250,1,\n";
        assertEquals(
                List.of("decimal: \"34.250\" in row 2 can be 34.25 or 34250."),
                questions(text, QATAR));
        Reading dot = new Reading(QATAR.timeZone(), Decimal.DOT, null, null);
        assertEquals("34.250", value(read(text, dot).lines().getFirst(), "DISCHARGE_CAPACITY"));
        Reading comma = new Reading(QATAR.timeZone(), Decimal.COMMA, null, null);
        assertEquals("34250", value(read(text, comma).lines().getFirst(), "DISCHARGE_CAPACITY"));
        // Both signs in one file: the file does not speak for the open one.
        assertEquals(
                1,
                questions(
                                "battery;tested_at;capacity_ah\nA;2026-12-07;34,2\nB;2026-12-07;34.2\nC;2026-12-07;34.250\n",
                                QATAR)
                        .size());
    }

    @Test
    void whatCanBeTwoDaysIsAsked() {
        String text = HEAD + "BAT-1,07/12/2026 09:35,34.2,1,\n";
        assertEquals(
                List.of("dates: \"07/12/2026 09:35\" in row 2 can be two different days."),
                questions(text, QATAR));
        Reading day = new Reading(QATAR.timeZone(), null, Dates.DAY_FIRST, null);
        assertEquals(
                Instant.parse("2026-12-07T06:35:00Z"),
                read(text, day).lines().getFirst().testedAt());
        Reading month = new Reading(QATAR.timeZone(), null, Dates.MONTH_FIRST, null);
        assertEquals(
                Instant.parse("2026-07-12T06:35:00Z"),
                read(text, month).lines().getFirst().testedAt());
        // One day after the 12th is enough to know it for the whole file.
        Content content = read(text + "BAT-2,12/13/2026 09:35,34.2,1,\n");
        assertEquals(Dates.MONTH_FIRST, content.how().dates());
        assertEquals(Instant.parse("2026-07-12T06:35:00Z"), content.lines().getFirst().testedAt());
    }

    @Test
    void whoseClockItWasIsAskedOnlyWhenTheFileDoesNotSayIt() {
        Reading nothing = new Reading(null, null, null, null);
        assertEquals(
                List.of("timeZone: \"2026-12-07 09:35\" in row 2 does not say whose clock it is."),
                questions(HEAD + "BAT-1,2026-12-07 09:35,34.2,1,\n", nothing));
        assertEquals(
                Instant.parse("2026-12-07T06:35:00Z"),
                read(HEAD + "BAT-1,2026-12-07T09:35:00+03:00,34.2,1,\n", nothing)
                        .lines()
                        .getFirst()
                        .testedAt());
    }

    @Test
    void howExactTheTesterIsComesFromTheRowOrFromThePerson() {
        Reading usual = new Reading(QATAR.timeZone(), null, null, new BigDecimal("0.4"));
        List<Line> lines =
                read(
                                "battery,tested_at,capacity_ah,capacity_uncertainty_ah\nA,2026-12-07,34.2,0.2\nB,2026-12-07,34.2,\nC,2026-12-07,34.2,0\nD,2026-12-07,34.2,-0.4\n",
                                usual)
                        .lines();
        assertEquals(new BigDecimal("0.2"), lines.get(0).values().getFirst().uncertainty());
        assertEquals(new BigDecimal("0.4"), lines.get(1).values().getFirst().uncertainty());
        assertEquals(
                new BigDecimal("0.4"),
                lines.get(2).values().getFirst().uncertainty(),
                "nobody measures without any error");
        assertEquals(List.of("capacity_uncertainty_ah"), wrong(lines.get(3)));
    }
}
