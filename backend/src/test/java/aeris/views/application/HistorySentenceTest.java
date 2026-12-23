package aeris.views.application;

import static org.junit.jupiter.api.Assertions.*;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.MatchResult;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/** One history, read in two languages. */
class HistorySentenceTest {
    private static final HistorySentence ENGLISH = HistorySentence.in(Locale.UK);
    private static final HistorySentence ARABIC =
            HistorySentence.in(Locale.forLanguageTag("ar-QA"));

    /** Something for every word that a sentence may need. */
    private static final HistoryFacts FACTS =
            new HistoryFacts(
                    Map.ofEntries(
                            Map.entry("numbers", "HT-88213"),
                            Map.entry("twice", "it was typed twice."),
                            Map.entry("slot", "Motor 3, back left"),
                            Map.entry("in", "MOT-0318"),
                            Map.entry("out", "MOT-0311"),
                            Map.entry("part", "BAT-0142"),
                            Map.entry("drone", "AX-07"),
                            Map.entry("description", "Propellers checked"),
                            Map.entry("value", "34"),
                            Map.entry("uncertainty", "0.4"),
                            Map.entry("unit", "Ah"),
                            Map.entry("percent", "82.9"),
                            Map.entry("minutes", "2.2"),
                            Map.entry("charge", "34"),
                            Map.entry("simulated", "true"),
                            Map.entry("of", "2026-12-12T08:00:00Z"),
                            Map.entry("until", "2027-01-14T08:00:00Z"),
                            Map.entry("moved", "BAT-0150"),
                            Map.entry("to", "Al Wakra"),
                            Map.entry("from", "Doha"),
                            Map.entry("number", "HT-1"),
                            Map.entry("scheme", "ELECTRONICS_ID"),
                            Map.entry("status", "WRONG"),
                            Map.entry("code", "BAT-1"),
                            Map.entry("exact", "false"),
                            Map.entry("cycles", "187"),
                            Map.entry("route", "REPAIR"),
                            Map.entry("outcome", "BETTER"),
                            Map.entry("before", "AX-1"),
                            Map.entry("after", "AX-2"),
                            Map.entry("note", "noted"),
                            Map.entry("reason", "voltage drops under load"),
                            Map.entry(
                                    "changes",
                                    Map.of(
                                            "manufactured_month",
                                            Arrays.asList(null, "2025-03-01"),
                                            "eu_status",
                                            Arrays.asList("ORIGINAL", "REPURPOSED"),
                                            "batch_code",
                                            Arrays.asList("B-7", null)))));

    private static List<String> cases(String language) throws IOException {
        String code =
                Files.readString(
                        Path.of(
                                "src/main/java/aeris/views/application/"
                                        + language
                                        + "History.java"));
        return Pattern.compile("case \"([A-Z_]+)\"")
                .matcher(code)
                .results()
                .map((MatchResult found) -> found.group(1))
                .toList();
    }

    @Test
    void whateverEnglishCanSayArabicCanSayToo() throws IOException {
        List<String> missing = new ArrayList<>(cases("English"));
        missing.removeAll(cases("Arabic"));
        assertEquals(List.of(), missing);
        // The line of a maintenance is what somebody typed, in their own language.
        for (String type : cases("English"))
            if (!type.equals("MAINTENANCE_RECORDED"))
                for (boolean ofDrone : new boolean[] {true, false}) {
                    String says = ARABIC.of(type, FACTS, ofDrone);
                    String own = says.replaceAll("\u2068[^\u2069]*\u2069", "");
                    assertFalse(own.matches(".*[A-Za-z].*"), type + ": " + says);
                    assertTrue(own.matches(".*[\u0600-\u06ff].*"), type + ": " + says);
                    assertTrue(ENGLISH.of(type, FACTS, ofDrone).matches("[\\x20-\\x7e±]+"), type);
                }
    }

    /** The marks around names and values are for the browser. Here they would only hide the sentence. */
    private static String arabic(String type, boolean ofDrone) {
        return ARABIC.of(type, FACTS, ofDrone).replaceAll("[\u2068\u2069]", "");
    }

    @Test
    void theSentencesReadLikeThis() {
        assertEquals(
                "Motor 3: MOT-0311 out, MOT-0318 in. Voltage drops under load",
                ENGLISH.of("COMPONENT_REPLACED", FACTS, true));
        assertEquals(
                "المحرّك 3: إخراج MOT-0311، وتركيب MOT-0318. voltage drops under load",
                arabic("COMPONENT_REPLACED", true));
        assertEquals(
                "Capacity test: 34.0 ± 0.4 Ah, 83% left, simulated",
                ENGLISH.of("CAPACITY_TEST", FACTS, false));
        assertEquals(
                "اختبار السعة: 34.0 ± 0.4 Ah، تبقّى 83%، محاكاة", arabic("CAPACITY_TEST", false));
        assertEquals(
                "Shared with Al Wakra until 14 January 2027. Voltage drops under load",
                ENGLISH.of("SHARED", FACTS, false));
        assertEquals(
                "المشاركة مع Al Wakra حتى 14 يناير 2027. voltage drops under load",
                arabic("SHARED", false));
        assertEquals(
                "Simulated flight with BAT-0142 of 2 minutes, 34% of the charge used. Noted",
                ENGLISH.of("FLIGHT_SUMMARY", FACTS, true));
        assertEquals(
                "رحلة محاكاة مع BAT-0142 مدتها دقيقتان، استهلكت 34% من الشحن. noted",
                arabic("FLIGHT_SUMMARY", true));
        assertEquals(
                "Facts about the battery: made in March 2025; batch B-7 taken away; status in the EU: repurposed, not original",
                ENGLISH.of("FACTS_CHANGED", FACTS, false));
        assertEquals(
                "بيانات البطارية: شهر الصنع مارس 2025؛ إزالة الدفعة B-7؛ الحالة في الاتحاد الأوروبي حُوّلت إلى غرض آخر، وليس أصلية",
                arabic("FACTS_CHANGED", false));
    }

    @Test
    void theNewestChangeIsShort() {
        assertEquals(
                "Motor 3, back left swapped",
                ENGLISH.inShort("COMPONENT_REPLACED", "Motor 3, back left"));
        assertEquals("تبديل المحرّك 3", ARABIC.inShort("COMPONENT_REPLACED", "Motor 3, back left"));
        assertEquals("تركيب البطارية", ARABIC.inShort("COMPONENT_INSTALLED", "Battery"));
        assertEquals("إخراج \u2068Winch\u2069", ARABIC.inShort("COMPONENT_REMOVED", "Winch"));
    }
}
