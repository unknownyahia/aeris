package aeris.evidence.domain;

import static aeris.evidence.api.EvidenceKind.*;

import aeris.evidence.api.CapacityTest;
import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.EvidenceValue;
import aeris.evidence.api.NewEvidence;
import aeris.evidence.api.Warning;
import aeris.shared.Days;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal.Mistake;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Can this test be right? Finds every mistake at once, so nobody has to send it once per mistake. It asks no database:
 * everything it needs comes in through the context.
 */
public final class EvidenceCheck {
    /** A clock may be wrong by this much. */
    public static final Duration CLOCK_ERROR = Duration.ofSeconds(2);

    static final String CAPACITY = "DISCHARGE_CAPACITY";

    /** All cycles of the battery. */
    public static final String CYCLES = "CYCLE_COUNT";

    /** What stood on the display, when the electronics are newer than the battery. Only AERIS writes it. */
    public static final String COUNTER = "CYCLE_COUNTER";

    private static final BigDecimal MOST = new BigDecimal("1.2");

    /** Less than this share of a new battery is hardly what somebody meant. */
    private static final BigDecimal LEAST = new BigDecimal("0.2");

    private static final int CYCLES_A_DAY = 10;
    private static final DateTimeFormatter MONTH =
            DateTimeFormatter.ofPattern("MMMM yyyy", Locale.ENGLISH);

    /**
     * @param sender who brings the test
     * @param source the source, if this organisation can see it
     * @param known this source has sent the record with this number before
     * @param protocol the protocol, if the test names one that exists
     * @param protocolNamed the test names a protocol, known or not
     * @param properties the known properties by their code
     * @param madeOn the first day of the month in which the part was made, if anybody knows it
     * @param before what is known from earlier tests. Only the warnings ask for it
     */
    public record Context(
            Sender sender,
            Source source,
            boolean known,
            boolean protocolNamed,
            Protocol protocol,
            Map<String, Property> properties,
            String category,
            Instant now,
            LocalDate madeOn,
            BigDecimal ratedCapacityAh,
            Before before) {
        public Context with(Before before) {
            return new Context(
                    sender,
                    source,
                    known,
                    protocolNamed,
                    protocol,
                    properties,
                    category,
                    now,
                    madeOn,
                    ratedCapacityAh,
                    before);
        }
    }

    /** The last capacity and the last number of cycles before this test. Empty when there is none. */
    public record Before(
            BigDecimal capacityAh,
            BigDecimal uncertaintyAh,
            Instant capacityAt,
            BigDecimal cycles,
            Instant cyclesAt,
            boolean sameDay) {
        public static final Before NOTHING = new Before(null, null, null, null, null, false);
    }

    private final NewEvidence test;
    private final Context at;
    private final List<Mistake> mistakes = new ArrayList<>();
    private final Map<String, EvidenceValue> values = new HashMap<>();

    private EvidenceCheck(NewEvidence test, Context at) {
        this.test = test;
        this.at = at;
        for (EvidenceValue value : test.values())
            if (values.put(value.property(), value) != null)
                wrong(value.property(), ErrorCode.BAD_REQUEST, "This value is given twice.");
    }

    public static List<Mistake> mistakes(NewEvidence test, Context context) {
        EvidenceCheck check = new EvidenceCheck(test, context);
        check.source();
        check.time();
        check.values();
        check.protocol();
        if (context.known())
            check.add(
                    "externalKey",
                    ErrorCode.ALREADY_EXISTS,
                    "This device has sent the record with this number before.");
        return List.copyOf(check.mistakes);
    }

    public static EnumSet<Warning> warnings(NewEvidence test, Context context) {
        return new EvidenceCheck(test, context).warnings();
    }

    /**
     * New electronics count from zero. The test then keeps both: all cycles of the battery, and what the display said.
     *
     * @param before the cycles from before the new electronics
     */
    public static NewEvidence withAllCycles(NewEvidence test, int before) {
        List<EvidenceValue> values = new ArrayList<>();
        for (EvidenceValue value : test.values())
            if (CYCLES.equals(value.property())) {
                values.add(
                        new EvidenceValue(
                                CYCLES,
                                value.value().add(BigDecimal.valueOf(before)),
                                value.unit(),
                                value.uncertainty()));
                values.add(new EvidenceValue(COUNTER, value.value(), value.unit(), null));
            } else values.add(value);
        return new NewEvidence(
                test.kind(),
                test.place(),
                test.observedAt(),
                test.sourceId(),
                test.protocol(),
                values,
                test.fileIds(),
                test.note(),
                test.externalKey());
    }

    /** The other way round: what the display said, for a test that is stored once more. */
    public static List<EvidenceValue> asOnTheDisplay(List<EvidenceValue> stored) {
        EvidenceValue counter =
                stored.stream().filter(v -> COUNTER.equals(v.property())).findFirst().orElse(null);
        if (counter == null) return stored;
        return stored.stream()
                .filter(v -> !COUNTER.equals(v.property()))
                .map(v ->
                        CYCLES.equals(v.property())
                                ? new EvidenceValue(
                                        CYCLES, counter.value(), v.unit(), v.uncertainty())
                                : v)
                .toList();
    }

    private void add(String field, ErrorCode code, String detail) {
        mistakes.add(new Mistake(field, code, detail));
    }

    private void wrong(String property, ErrorCode code, String detail) {
        add("values." + property, code, detail);
    }

    private void source() {
        Source source = at.source();
        if (source == null)
            add(
                    "sourceId",
                    ErrorCode.SOURCE_REQUIRED,
                    "Choose a test device of your organisation.");
        else if (!source.own())
            add(
                    "sourceId",
                    ErrorCode.SOURCE_MISMATCH,
                    "This test device belongs to another organisation.");
        else if (!at.sender().speaksFor(source))
            add(
                    "sourceId",
                    ErrorCode.SOURCE_MISMATCH,
                    at.sender().device() == null
                            ? "\"%s\" sends its values itself. Choose a device that you read off."
                                    .formatted(source.name())
                            : "This account belongs to another device, and sends only for that one.");
        else if (!source.active())
            add(
                    "sourceId",
                    ErrorCode.SOURCE_SWITCHED_OFF,
                    "\"%s\" is switched off in the settings.".formatted(source.name()));
    }

    private void time() {
        if (test.observedAt().isAfter(at.now().plus(CLOCK_ERROR)))
            add(
                    "observedAt",
                    ErrorCode.FUTURE_OBSERVATION,
                    "This time lies in the future. Check the clock of the test device.");
        else if (Days.of(test.observedAt()).isBefore(earliest()))
            add(
                    "observedAt",
                    ErrorCode.BEFORE_PART_EXISTED,
                    at.madeOn() == null
                            ? "This is more than 30 years ago. Check the year."
                            : "The part was made in %s, so it cannot have been tested before."
                                    .formatted(MONTH.format(at.madeOn())));
    }

    private LocalDate earliest() {
        return at.madeOn() != null ? at.madeOn() : Days.of(at.now()).minusYears(30);
    }

    private void values() {
        for (EvidenceValue value : values.values()) {
            if (COUNTER.equals(value.property())) {
                wrong(
                        COUNTER,
                        ErrorCode.UNKNOWN_PROPERTY,
                        "Send CYCLE_COUNT as the display shows it. AERIS works out this one.");
                continue;
            }
            Property property = at.properties().get(value.property());
            if (property == null) {
                wrong(
                        value.property(),
                        ErrorCode.UNKNOWN_PROPERTY,
                        "AERIS does not know this value.");
                continue;
            }
            if (!property.category().equals(at.category())) {
                wrong(
                        value.property(),
                        ErrorCode.UNKNOWN_PROPERTY,
                        "This value makes no sense for this kind of part.");
                continue;
            }
            if (!property.unit().equals(value.unit())) {
                wrong(value.property(), ErrorCode.UNIT_MISMATCH, unit(property, value));
                continue;
            }
            if (CAPACITY.equals(value.property()) && !capacity(value)) continue;
            if (value.value().compareTo(property.minimum()) < 0
                    || value.value().compareTo(property.maximum()) > 0)
                wrong(
                        value.property(),
                        ErrorCode.OUT_OF_RANGE,
                        "Only values from %s to %s %s are possible."
                                .formatted(
                                        plain(property.minimum()),
                                        plain(property.maximum()),
                                        property.unit()));
        }
        if (test.kind() == CAPACITY_TEST && !values.containsKey(CAPACITY))
            wrong(CAPACITY, ErrorCode.VALUE_MISSING, "A capacity test needs the capacity in Ah.");
        if (test.kind() == RESISTANCE_TEST
                && !values.containsKey("PACK_RESISTANCE")
                && !values.containsKey("CELL_RESISTANCE_MAX"))
            wrong(
                    "PACK_RESISTANCE",
                    ErrorCode.VALUE_MISSING,
                    "A resistance test needs the resistance in mOhm.");
        boolean told = test.note() != null && !test.note().isBlank();
        boolean shown = test.fileIds() != null && !test.fileIds().isEmpty();
        if (values.isEmpty() && !told && !shown && test.kind() != CAPACITY_TEST)
            add("note", ErrorCode.VALUE_MISSING, "Say what you found, or add a photo.");
    }

    /** Milliampere-hours typed as ampere-hours are the most common mistake of all. Says whether the number can be right. */
    private boolean capacity(EvidenceValue value) {
        BigDecimal rated = at.ratedCapacityAh();
        if (value.value().signum() == 0) {
            wrong(CAPACITY, ErrorCode.OUT_OF_RANGE, "A capacity of 0 Ah is not a result.");
            return false;
        }
        if (rated == null || value.value().compareTo(rated.multiply(MOST)) <= 0) return true;
        BigDecimal smaller = value.value().movePointLeft(3);
        boolean milli =
                smaller.compareTo(rated.multiply(MOST)) <= 0
                        && smaller.compareTo(rated.multiply(LEAST)) >= 0;
        String hint =
                milli
                        ? " Did you mean %s Ah? %s mAh are %1$s Ah."
                                .formatted(plain(smaller), plain(value.value()))
                        : " Check the number and the unit.";
        wrong(
                CAPACITY,
                ErrorCode.OUT_OF_RANGE,
                "A new battery of this model holds %s Ah.%s".formatted(plain(rated), hint));
        return false;
    }

    private static String unit(Property property, EvidenceValue value) {
        String text = "This value needs the unit %s.".formatted(property.unit());
        if (("m" + property.unit()).equals(value.unit()))
            text +=
                    " %s %s are %s %s."
                            .formatted(
                                    plain(value.value()),
                                    value.unit(),
                                    plain(value.value().movePointLeft(3)),
                                    property.unit());
        return text;
    }

    private void protocol() {
        Protocol protocol = at.protocol();
        if (protocol == null) {
            if (at.protocolNamed())
                add(
                        "protocol",
                        ErrorCode.PROTOCOL_REQUIRED,
                        "AERIS does not know this protocol. Choose one from the list.");
            else if (test.kind() == CAPACITY_TEST
                    && at.source() != null
                    && at.source().kind() == Source.Kind.BENCH_TESTER)
                add(
                        "protocol",
                        ErrorCode.PROTOCOL_REQUIRED,
                        "Say which protocol the test followed. Without it, nobody can compare the number.");
            return;
        }
        if (protocol.status() == Protocol.Status.RETIRED)
            add(
                    "protocol",
                    ErrorCode.PROTOCOL_REQUIRED,
                    "This protocol is no longer used. Choose a newer version.");
        if (test.kind() != CAPACITY_TEST) return;
        for (String property : protocol.body().requires())
            if (!values.containsKey(property)
                    && mistakes.stream().noneMatch(m -> m.field().equals("values." + property)))
                wrong(
                        property,
                        ErrorCode.VALUE_MISSING,
                        "The protocol needs this value: %s.".formatted(name(property)));
        for (String property : protocol.body().requiresUncertainty()) {
            EvidenceValue value = values.get(property);
            if (value != null && (value.uncertainty() == null || value.uncertainty().signum() == 0))
                add(
                        "values." + property + ".uncertainty",
                        ErrorCode.UNCERTAINTY_REQUIRED,
                        "Say how exact the test device is, for example plus or minus 0.4.");
        }
    }

    private String name(String property) {
        Property known = at.properties().get(property);
        return known == null ? property : known.name() + " in " + known.unit();
    }

    private EnumSet<Warning> warnings() {
        EnumSet<Warning> found = EnumSet.noneOf(Warning.class);
        Source source = at.source();
        if (source.kind() == Source.Kind.BENCH_TESTER
                && (source.calibratedUntil() == null
                        || source.calibratedUntil().isBefore(Days.of(test.observedAt()))))
            found.add(Warning.CALIBRATION_ENDED);
        EvidenceKind kind = test.kind();
        Before before = at.before();
        // A battery flies several times a day, and people look at it as often as they like.
        if (before.sameDay() && (kind == CAPACITY_TEST || kind == RESISTANCE_TEST))
            found.add(Warning.SAME_DAY_TEST);
        EvidenceValue capacity = values.get(CAPACITY);
        BigDecimal rated = at.ratedCapacityAh();
        if (kind == CAPACITY_TEST && capacity != null && rated != null) {
            BigDecimal off = orZero(capacity.uncertainty());
            if (capacity.value().subtract(off).compareTo(rated) > 0)
                found.add(Warning.ABOVE_RATED_CAPACITY);
            if (before.capacityAh() != null) {
                BigDecimal more = capacity.value().subtract(before.capacityAh());
                if (more.compareTo(off.add(orZero(before.uncertaintyAh()))) > 0
                        && more.compareTo(rated.multiply(CapacityTest.ODDLY_BETTER)) > 0)
                    found.add(Warning.BETTER_THAN_BEFORE);
            }
        }
        EvidenceValue cycles = values.get(CYCLES);
        if (cycles != null && before.cycles() != null) {
            long days = Duration.between(before.cyclesAt(), test.observedAt()).toDays() + 1;
            BigDecimal more = cycles.value().subtract(before.cycles());
            if (more.signum() < 0 || more.compareTo(BigDecimal.valueOf(days * CYCLES_A_DAY)) > 0)
                found.add(Warning.FASTER_THAN_POSSIBLE);
        }
        return found;
    }

    private static BigDecimal orZero(BigDecimal value) {
        return value == null ? BigDecimal.ZERO : value;
    }

    private static String plain(BigDecimal value) {
        return value.stripTrailingZeros().toPlainString();
    }
}
