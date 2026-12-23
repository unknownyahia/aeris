package aeris.passport.domain;

import static aeris.parts.api.BatteryModel.Audience.*;

import aeris.assessment.api.Health;
import aeris.evidence.api.Basis;
import aeris.parts.api.BatteryModel.Audience;
import aeris.parts.api.BatteryModel.BatteryClass;
import aeris.parts.api.BatteryUnit.EuStatus;
import aeris.passport.domain.BatteryFacts.Reading;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * What the EU asks about one battery and not about its model, field by field. The numbers are those of
 * docs/battery-passport-fields.md. The fields of the model are in PassportFields of the module `parts`.
 */
public final class BatteryFields {
    public record Field(
            int number, String key, Audience access, boolean needed, List<Value> values) {}

    /**
     * One thing that is known: a number with its unit, or words.
     *
     * @param property which one, when a field asks for several
     * @param basis how somebody came to know it, `at` when, and `evidenceId` where it stands. Empty for words
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Value(
            String property,
            BigDecimal number,
            String unit,
            String text,
            Basis basis,
            Instant at,
            UUID evidenceId) {
        static Value of(String text) {
            return new Value(null, null, null, text, null, null, null);
        }

        static Value of(String property, Reading reading) {
            return new Value(
                    property,
                    reading.value(),
                    reading.unit(),
                    null,
                    reading.basis(),
                    reading.at(),
                    reading.test());
        }
    }

    private BatteryFields() {}

    /**
     * @param asked whether batteries of this class need a passport at all
     */
    public static List<Field> of(BatteryFacts b, boolean asked) {
        BatteryClass kind =
                b.type().battery() == null
                        ? BatteryClass.UNKNOWN
                        : b.type().battery().euBatteryClass();
        // Annex VII is only about storage at a fixed place, light transport and electric vehicles.
        boolean annexVII =
                kind == BatteryClass.LMT || kind == BatteryClass.EV || kind == BatteryClass.UNKNOWN;
        boolean secondLife =
                b.status() == EuStatus.REPURPOSED || b.status() == EuStatus.REMANUFACTURED;
        List<Field> all = new ArrayList<>();
        all.add(field(4, "serialNumber", asked, words(b.numbers().stream(), b.batch())));
        all.add(field(5, "placeOfManufacture", asked, words(Stream.of(), b.madeAt())));
        all.add(
                field(
                        6,
                        "monthOfManufacture",
                        asked,
                        words(
                                Stream.of(),
                                b.madeIn() == null
                                        ? null
                                        : DateTimeFormatter.ofPattern("uuuu-MM")
                                                .format(b.madeIn()))));
        all.add(
                field(
                        36,
                        "valuesWhenNew",
                        asked,
                        readings(
                                b.first(),
                                "DISCHARGE_CAPACITY",
                                "POWER_CAPABILITY",
                                "PACK_RESISTANCE",
                                "ROUND_TRIP_EFFICIENCY")));
        all.add(field(37, "remainingCapacity", asked && annexVII, health(b)));
        all.add(
                field(
                        38,
                        "remainingPerformance",
                        asked && annexVII,
                        readings(
                                b.newest(),
                                "POWER_CAPABILITY",
                                "ROUND_TRIP_EFFICIENCY",
                                "SELF_DISCHARGE",
                                "PACK_RESISTANCE")));
        all.add(field(39, "certifiedEnergy", asked && kind == BatteryClass.EV, List.of()));
        all.add(field(40, "status", asked, words(Stream.of(), Objects.toString(b.status(), null))));
        all.add(
                field(
                        41,
                        "firstUse",
                        asked && annexVII,
                        words(Stream.of(), Objects.toString(b.firstUse(), null))));
        all.add(
                field(
                        42,
                        "throughput",
                        asked && annexVII,
                        readings(b.newest(), "ENERGY_THROUGHPUT", "CAPACITY_THROUGHPUT")));
        all.add(field(43, "cycles", asked, readings(b.newest(), "CYCLE_COUNT")));
        all.add(
                field(
                        44,
                        "harmfulEvents",
                        asked && annexVII,
                        readings(
                                b.newest(),
                                "DEEP_DISCHARGE_COUNT",
                                "EXTREME_TEMPERATURE_TIME",
                                "EXTREME_TEMPERATURE_CHARGING")));
        all.add(
                field(
                        45,
                        "inspections",
                        asked,
                        b.inspections() == 0
                                ? List.of()
                                : List.of(
                                        new Value(
                                                null,
                                                new BigDecimal(b.inspections()),
                                                null,
                                                null,
                                                null,
                                                null,
                                                null))));
        all.add(
                field(
                        46,
                        "operatingConditions",
                        asked,
                        readings(b.newest(), "TEMPERATURE_MAX", "STATE_OF_CHARGE")));
        all.add(new Field(47, "identifier", PUBLIC, asked, words(Stream.of(), b.address())));
        all.add(new Field(48, "issuer", PUBLIC, asked, List.of()));
        all.add(new Field(49, "registration", PUBLIC, asked, List.of()));
        all.add(new Field(50, "earlierPassport", PUBLIC, asked && secondLife, List.of()));
        return all;
    }

    private static Field field(int number, String key, boolean needed, List<Value> values) {
        return new Field(number, key, LEGITIMATE_INTEREST, needed, values);
    }

    private static List<Value> words(Stream<String> some, String more) {
        return Stream.concat(some, Stream.ofNullable(more)).map(Value::of).toList();
    }

    private static List<Value> readings(Map<String, Reading> from, String... properties) {
        return Stream.of(properties)
                .filter(from::containsKey)
                .map(p -> Value.of(p, from.get(p)))
                .toList();
    }

    private static List<Value> health(BatteryFacts b) {
        if (!b.hasHealth()) return List.of();
        Health health = b.health();
        Basis basis =
                health.simulated()
                        ? Basis.SIMULATED
                        : health.kind() == Health.Kind.MEASURED_CAPACITY
                                ? Basis.MEASURED
                                : Basis.ESTIMATED;
        return List.of(
                new Value(
                        null,
                        health.retentionPercent(),
                        "%",
                        null,
                        basis,
                        health.measuredAt(),
                        b.healthTest()));
    }
}
