package aeris.evidence.domain;

import static org.junit.jupiter.api.Assertions.*;

import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.EvidenceValue;
import aeris.evidence.api.NewEvidence;
import aeris.evidence.api.Place;
import aeris.evidence.api.ProtocolName;
import aeris.evidence.api.Warning;
import aeris.evidence.domain.EvidenceCheck.Before;
import aeris.evidence.domain.EvidenceCheck.Context;
import aeris.evidence.domain.Protocol.Body;
import aeris.evidence.domain.Protocol.Range;
import aeris.evidence.domain.Source.Kind;
import aeris.shared.Refusal.Mistake;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.UnaryOperator;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

class EvidenceCheckTest {
    private static final Instant NOW = Instant.parse("2026-12-22T09:00:00Z");
    private static final Instant TODAY = Instant.parse("2026-12-22T08:00:00Z");
    private static final Map<String, Property> PROPERTIES =
            Map.of(
                    "DISCHARGE_CAPACITY", property("DISCHARGE_CAPACITY", "Ah", 1000, "BATTERY"),
                    "DISCHARGE_CURRENT", property("DISCHARGE_CURRENT", "A", 2000, "BATTERY"),
                    "TEMPERATURE_START", property("TEMPERATURE_START", "degC", 90, "BATTERY"),
                    "PACK_RESISTANCE", property("PACK_RESISTANCE", "mOhm", 10000, "BATTERY"),
                    "CYCLE_COUNT", property("CYCLE_COUNT", "cycles", 100000, "BATTERY"),
                    "THRUST", property("THRUST", "N", 1000, "MOTOR"));
    private static final Protocol PROTOCOL = protocol(Protocol.Status.ACTIVE);
    private static final Source BENCH = source(Kind.BENCH_TESTER, "2027-06-30", true, true);

    private static Property property(String code, String unit, int most, String category) {
        return new Property(code, code, unit, BigDecimal.ZERO, new BigDecimal(most), category);
    }

    private static Protocol protocol(Protocol.Status status) {
        return new Protocol(
                "CAP-TEST",
                "1.0",
                status,
                new Body(
                        new BigDecimal("0.2"),
                        new BigDecimal("0.02"),
                        new Range(new BigDecimal("20"), new BigDecimal("25")),
                        List.of("DISCHARGE_CAPACITY", "DISCHARGE_CURRENT", "TEMPERATURE_START"),
                        List.of("CYCLE_COUNT"),
                        List.of("DISCHARGE_CAPACITY"),
                        null));
    }

    private static Source source(Kind kind, String until, boolean active, boolean own) {
        return new Source(
                UUID.randomUUID(),
                kind,
                "Bench 2",
                until == null ? null : LocalDate.parse(until),
                active,
                own);
    }

    private static EvidenceValue value(String property, String value, String unit, String off) {
        return new EvidenceValue(
                property, new BigDecimal(value), unit, off == null ? null : new BigDecimal(off));
    }

    private static List<EvidenceValue> values(String capacity, EvidenceValue... more) {
        List<EvidenceValue> all =
                new ArrayList<>(
                        List.of(
                                value("DISCHARGE_CAPACITY", capacity, "Ah", "0.4"),
                                value("DISCHARGE_CURRENT", "8.2", "A", null),
                                value("TEMPERATURE_START", "22", "degC", null)));
        all.addAll(List.of(more));
        return all;
    }

    private static NewEvidence test(EvidenceKind kind, Instant at, List<EvidenceValue> values) {
        return new NewEvidence(
                kind,
                Place.ON_BENCH,
                at,
                UUID.randomUUID(),
                kind == EvidenceKind.CAPACITY_TEST ? new ProtocolName("CAP-TEST", "1.0") : null,
                values,
                null,
                null,
                null);
    }

    private record Known(
            Sender sender,
            Source source,
            boolean sentBefore,
            boolean named,
            Protocol protocol,
            LocalDate madeOn,
            String rated,
            Before before) {
        Context context() {
            return new Context(
                    sender,
                    source,
                    sentBefore,
                    named,
                    protocol,
                    PROPERTIES,
                    "BATTERY",
                    NOW,
                    madeOn,
                    rated == null ? null : new BigDecimal(rated),
                    before);
        }

        Known with(Source other) {
            return new Known(sender, other, sentBefore, named, protocol, madeOn, rated, before);
        }

        Known from(Sender other) {
            return new Known(other, source, sentBefore, named, protocol, madeOn, rated, before);
        }

        Known following(boolean named, Protocol other) {
            return new Known(sender, source, sentBefore, named, other, madeOn, rated, before);
        }

        Known after(Before other) {
            return new Known(sender, source, sentBefore, named, protocol, madeOn, rated, other);
        }
    }

    private static final Known USUAL =
            new Known(
                    Sender.PERSON,
                    BENCH,
                    false,
                    true,
                    PROTOCOL,
                    LocalDate.parse("2025-03-01"),
                    "41",
                    Before.NOTHING);

    private static List<String> mistakes(NewEvidence test, UnaryOperator<Known> change) {
        return EvidenceCheck.mistakes(test, change.apply(USUAL).context()).stream()
                .map(m -> m.field() + " " + m.code())
                .toList();
    }

    private static NewEvidence capacity(String ah) {
        return test(EvidenceKind.CAPACITY_TEST, TODAY, values(ah));
    }

    @Test
    void aGoodTestHasNoMistakeAndNoWarning() {
        assertEquals(List.of(), mistakes(capacity("34"), k -> k));
        assertEquals(EnumSet.noneOf(Warning.class), warnings(capacity("34"), k -> k));
    }

    @Test
    void everyKindOfMistakeHasItsOwnCode() {
        assertEquals(
                List.of("sourceId SOURCE_REQUIRED"), mistakes(capacity("34"), k -> k.with(null)));
        assertEquals(
                List.of("sourceId SOURCE_MISMATCH"),
                mistakes(
                        capacity("34"), k -> k.with(source(Kind.BENCH_TESTER, null, true, false))));
        assertEquals(
                List.of("sourceId SOURCE_SWITCHED_OFF"),
                mistakes(
                        capacity("34"), k -> k.with(source(Kind.BENCH_TESTER, null, false, true))));
        var type = EvidenceKind.CAPACITY_TEST;
        assertEquals(
                List.of("observedAt FUTURE_OBSERVATION"),
                mistakes(test(type, NOW.plusSeconds(3), values("34")), k -> k));
        assertEquals(
                List.of(), mistakes(test(type, NOW.plusSeconds(2), values("34")), k -> k), "2 s");
        assertEquals(
                List.of("observedAt BEFORE_PART_EXISTED"),
                mistakes(test(type, Instant.parse("2025-02-20T08:00:00Z"), values("34")), k -> k));
        assertEquals(
                List.of("observedAt BEFORE_PART_EXISTED"),
                mistakes(
                        test(type, Instant.parse("1970-01-01T00:00:00Z"), values("34")),
                        k ->
                                new Known(
                                        Sender.PERSON,
                                        BENCH,
                                        false,
                                        true,
                                        PROTOCOL,
                                        null,
                                        "41",
                                        Before.NOTHING)));
        assertEquals(
                List.of("values.COLOUR UNKNOWN_PROPERTY"),
                mistakes(test(type, TODAY, values("34", value("COLOUR", "1", "", null))), k -> k));
        assertEquals(
                List.of("values.THRUST UNKNOWN_PROPERTY"),
                mistakes(test(type, TODAY, values("34", value("THRUST", "1", "N", null))), k -> k));
        assertEquals(
                List.of("values.CYCLE_COUNT OUT_OF_RANGE"),
                mistakes(
                        test(type, TODAY, values("34", value("CYCLE_COUNT", "-1", "cycles", null))),
                        k -> k));
        assertEquals(
                List.of("values.CYCLE_COUNT BAD_REQUEST"),
                mistakes(
                        test(
                                type,
                                TODAY,
                                values(
                                        "34",
                                        value("CYCLE_COUNT", "1", "cycles", null),
                                        value("CYCLE_COUNT", "2", "cycles", null))),
                        k -> k));
        assertEquals(
                List.of("protocol PROTOCOL_REQUIRED"),
                mistakes(capacity("34"), k -> k.following(false, null)));
        assertEquals(
                List.of("protocol PROTOCOL_REQUIRED"),
                mistakes(capacity("34"), k -> k.following(true, null)));
        assertEquals(
                List.of("protocol PROTOCOL_REQUIRED"),
                mistakes(
                        capacity("34"), k -> k.following(true, protocol(Protocol.Status.RETIRED))));
        assertEquals(
                List.of(
                        "values.DISCHARGE_CURRENT VALUE_MISSING",
                        "values.TEMPERATURE_START VALUE_MISSING"),
                mistakes(
                        test(type, TODAY, List.of(value("DISCHARGE_CAPACITY", "34", "Ah", "0.4"))),
                        k -> k));
        assertEquals(
                List.of("values.DISCHARGE_CAPACITY.uncertainty UNCERTAINTY_REQUIRED"),
                mistakes(
                        test(
                                type,
                                TODAY,
                                List.of(
                                        value("DISCHARGE_CAPACITY", "34", "Ah", null),
                                        value("DISCHARGE_CURRENT", "8.2", "A", null),
                                        value("TEMPERATURE_START", "22", "degC", null))),
                        k -> k));
        assertEquals(
                List.of("values.PACK_RESISTANCE VALUE_MISSING"),
                mistakes(
                        test(
                                EvidenceKind.RESISTANCE_TEST,
                                TODAY,
                                List.of(value("CYCLE_COUNT", "3", "cycles", null))),
                        k -> k));
        assertEquals(
                List.of("note VALUE_MISSING"),
                mistakes(test(EvidenceKind.INSPECTION, TODAY, List.of()), k -> k));
    }

    @Test
    void everybodySpeaksOnlyForTheOwnSource() {
        Source link = source(Kind.LIVE_LINK, null, true, true);
        Source simulator = source(Kind.SIMULATOR, null, true, true);
        var mismatch = List.of("sourceId SOURCE_MISMATCH");
        assertEquals(List.of(), mistakes(capacity("34"), k -> k.from(Sender.device(BENCH.id()))));
        assertEquals(
                List.of(),
                mistakes(capacity("34"), k -> k.with(link).from(Sender.device(link.id()))));
        assertEquals(
                mismatch,
                mistakes(capacity("34"), k -> k.from(Sender.device(link.id()))),
                "a device for another one");
        assertEquals(mismatch, mistakes(capacity("34"), k -> k.with(link)), "a person for a link");
        assertEquals(
                mismatch,
                mistakes(capacity("34"), k -> k.with(simulator)),
                "a person for the simulator");
        assertEquals(
                mismatch,
                mistakes(capacity("34"), k -> k.from(Sender.SIMULATOR)),
                "the simulator for a tester");
        assertEquals(
                List.of(),
                mistakes(
                        test(
                                EvidenceKind.FLIGHT_SUMMARY,
                                TODAY,
                                List.of(value("CYCLE_COUNT", "3", "cycles", null))),
                        k -> k.with(simulator).from(Sender.SIMULATOR)));
        Mistake said =
                EvidenceCheck.mistakes(capacity("34"), USUAL.with(link).context()).getFirst();
        assertEquals(
                "\"Bench 2\" sends its values itself. Choose a device that you read off.",
                said.detail());
    }

    @Test
    void aRecordThatADeviceSendsTwiceIsKnown() {
        assertEquals(
                List.of("externalKey ALREADY_EXISTS"),
                mistakes(
                        capacity("34"),
                        k ->
                                new Known(
                                        k.sender(),
                                        k.source(),
                                        true,
                                        true,
                                        PROTOCOL,
                                        null,
                                        "41",
                                        Before.NOTHING)));
    }

    /** Whoever adds a way to say no also adds a test for it. */
    @Test
    void everyCodeThatTheGatewayCanGiveHasATestHere() throws IOException {
        String here = "java/aeris/evidence/domain/EvidenceCheck";
        String check = Files.readString(Path.of("src/main/" + here + ".java"));
        String tests = Files.readString(Path.of("src/test/" + here + "Test.java"));
        List<String> untested =
                Pattern.compile("ErrorCode\\.([A-Z_]+)")
                        .matcher(check)
                        .results()
                        .map(m -> m.group(1))
                        .distinct()
                        .filter(code -> !tests.contains(" " + code + "\""))
                        .toList();
        assertEquals(List.of(), untested);
    }

    @Test
    void allMistakesAreNamedAtOnce() {
        var wrong =
                test(
                        EvidenceKind.CAPACITY_TEST,
                        NOW.plusSeconds(3600),
                        List.of(
                                value("DISCHARGE_CAPACITY", "34000", "mAh", "0.4"),
                                value("DISCHARGE_CURRENT", "8.2", "A", null)));
        assertEquals(
                List.of(
                        "sourceId SOURCE_REQUIRED",
                        "observedAt FUTURE_OBSERVATION",
                        "values.DISCHARGE_CAPACITY UNIT_MISMATCH",
                        "values.TEMPERATURE_START VALUE_MISSING"),
                mistakes(wrong, k -> k.with(null)).stream().sorted((a, b) -> 0).toList());
    }

    @Test
    void theMostCommonMistakeGetsAHelpfulSentence() {
        Mistake typed = EvidenceCheck.mistakes(capacity("34000"), USUAL.context()).getFirst();
        assertEquals(
                "A new battery of this model holds 41 Ah. Did you mean 34 Ah? 34000 mAh are 34 Ah.",
                typed.detail());
        Mistake unit =
                EvidenceCheck.mistakes(
                                test(
                                        EvidenceKind.CAPACITY_TEST,
                                        TODAY,
                                        List.of(
                                                value("DISCHARGE_CAPACITY", "34000", "mAh", "400"),
                                                value("DISCHARGE_CURRENT", "8.2", "A", null),
                                                value("TEMPERATURE_START", "22", "degC", null))),
                                USUAL.context())
                        .getFirst();
        assertEquals("This value needs the unit Ah. 34000 mAh are 34 Ah.", unit.detail());
        assertEquals(
                List.of("values.DISCHARGE_CAPACITY OUT_OF_RANGE"), mistakes(capacity("0"), k -> k));
        assertEquals(
                List.of("values.DISCHARGE_CAPACITY OUT_OF_RANGE"),
                mistakes(capacity("49.3"), k -> k),
                "more than 120% of a new one");
    }

    private static EnumSet<Warning> warnings(NewEvidence test, UnaryOperator<Known> change) {
        return EvidenceCheck.warnings(test, change.apply(USUAL).context());
    }

    private static Before before(String ah, String cycles, String cyclesAt, boolean sameDay) {
        return new Before(
                ah == null ? null : new BigDecimal(ah),
                new BigDecimal("0.4"),
                null,
                cycles == null ? null : new BigDecimal(cycles),
                cyclesAt == null ? null : Instant.parse(cyclesAt),
                sameDay);
    }

    @Test
    void oddThingsAreKeptWithARemark() {
        assertEquals(
                EnumSet.of(Warning.CALIBRATION_ENDED),
                warnings(
                        capacity("34"),
                        k -> k.with(source(Kind.BENCH_TESTER, "2026-12-21", true, true))));
        assertEquals(
                EnumSet.of(Warning.CALIBRATION_ENDED),
                warnings(capacity("34"), k -> k.with(source(Kind.BENCH_TESTER, null, true, true))));
        assertEquals(
                EnumSet.noneOf(Warning.class),
                warnings(
                        capacity("34"),
                        k -> k.with(source(Kind.BENCH_TESTER, "2026-12-22", true, true))),
                "the last day counts");
        assertEquals(EnumSet.of(Warning.ABOVE_RATED_CAPACITY), warnings(capacity("41.5"), k -> k));
        assertEquals(EnumSet.noneOf(Warning.class), warnings(capacity("41.3"), k -> k));
        assertEquals(
                EnumSet.of(Warning.BETTER_THAN_BEFORE),
                warnings(capacity("34"), k -> k.after(before("32", null, null, false))));
        assertEquals(
                EnumSet.noneOf(Warning.class),
                warnings(capacity("34"), k -> k.after(before("33.5", null, null, false))));
        assertEquals(
                EnumSet.of(Warning.SAME_DAY_TEST),
                warnings(capacity("34"), k -> k.after(before("34", null, null, true))));
        assertEquals(
                EnumSet.noneOf(Warning.class),
                warnings(
                        test(EvidenceKind.FLIGHT_SUMMARY, TODAY, List.of()),
                        k -> k.after(before("34", null, null, true))),
                "a battery flies more than once a day");
        var counted =
                test(
                        EvidenceKind.CAPACITY_TEST,
                        TODAY,
                        values("34", value("CYCLE_COUNT", "212", "cycles", null)));
        assertEquals(
                EnumSet.of(Warning.FASTER_THAN_POSSIBLE),
                warnings(counted, k -> k.after(before(null, "213", "2026-12-01T00:00:00Z", false))),
                "a counter never goes back");
        assertEquals(
                EnumSet.of(Warning.FASTER_THAN_POSSIBLE),
                warnings(
                        counted, k -> k.after(before(null, "100", "2026-12-20T00:00:00Z", false))));
        assertEquals(
                EnumSet.noneOf(Warning.class),
                warnings(
                        counted, k -> k.after(before(null, "200", "2026-12-20T00:00:00Z", false))));
    }

    @Test
    void aProtocolKnowsItsLimits() {
        BigDecimal rated = new BigDecimal("41");
        assertTrue(PROTOCOL.covers(new BigDecimal("20"), new BigDecimal("8.2"), rated));
        assertTrue(PROTOCOL.covers(new BigDecimal("25"), new BigDecimal("8.364"), rated));
        assertFalse(PROTOCOL.covers(new BigDecimal("25.1"), new BigDecimal("8.2"), rated));
        assertFalse(PROTOCOL.covers(new BigDecimal("22"), new BigDecimal("8.4"), rated));
        assertFalse(PROTOCOL.covers(null, new BigDecimal("8.2"), rated));
        assertFalse(PROTOCOL.covers(new BigDecimal("22"), null, rated));
    }
}
