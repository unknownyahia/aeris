package aeris.parts.domain;

import static aeris.shared.ErrorCode.*;

import aeris.parts.api.BatteryModel;
import aeris.parts.api.BatteryModel.SourcedValue;
import aeris.parts.api.PublicFields;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal.Mistake;
import java.lang.reflect.RecordComponent;
import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Looks for mistakes that people make when they copy a data sheet: another unit, two numbers swapped, a value without
 * its source. Every sentence says what does not fit and what to look at.
 */
public final class BatteryModelCheck {
    private static final BigDecimal THOUSAND = new BigDecimal(1000);

    /** The largest pack that anybody would hang under a drone. Above it, the unit is wrong and not the drone. */
    private static final BigDecimal LARGEST_WH = new BigDecimal(50_000);

    /** One lithium cell, from the lowest nominal voltage (LFP) to the highest one, with room on both sides. */
    private static final BigDecimal[] VOLTS_PER_CELL = {
        new BigDecimal("2.0"), new BigDecimal("4.2")
    };

    /** Energy per weight of real packs: old ones with a heavy case, and the best of the next years. */
    private static final BigDecimal[] WH_PER_KG = {new BigDecimal(20), new BigDecimal(600)};

    private final BatteryModel model;
    private final List<Mistake> found = new ArrayList<>();

    private BatteryModelCheck(BatteryModel model) {
        this.model = model;
    }

    /** An empty list means that nothing speaks against this model. */
    public static List<Mistake> mistakes(BatteryModel model, LocalDate today) {
        BatteryModelCheck check = new BatteryModelCheck(model);
        check.energy();
        check.voltages();
        check.cells();
        check.weight();
        check.passport();
        check.sources(today);
        return check.found;
    }

    private void say(ErrorCode code, String field, String detail) {
        found.add(new Mistake(field, code, detail));
    }

    /** Volts times ampere-hours are watt-hours. A factor of 1000 between them is always the same slip. */
    private void energy() {
        BigDecimal ah = model.ratedCapacityAh();
        BigDecimal wh = model.ratedEnergyWh();
        BigDecimal product = model.nominalVoltageV().multiply(ah);
        if (wh != null && between(wh, times(product, "0.9"), times(product, "1.1"))) {
            if (product.compareTo(LARGEST_WH) > 0) tooLarge(product);
            return;
        }
        boolean milli =
                wh == null
                        ? product.compareTo(LARGEST_WH) > 0
                        : between(wh, times(product, "0.0009"), times(product, "0.0011"));
        if (milli && ah.compareTo(THOUSAND) >= 0) milliampere(ah);
        else if (milli && wh != null)
            say(
                    UNIT_MISMATCH,
                    "ratedEnergyWh",
                    "%s looks like kilowatt-hours (kWh). In watt-hours it is %s."
                            .formatted(number(wh), number(wh.multiply(THOUSAND))));
        else if (wh != null)
            say(
                    OUT_OF_RANGE,
                    "ratedEnergyWh",
                    "%s V times %s Ah is %s Wh, and %s Wh does not fit. Look at the three numbers again."
                            .formatted(
                                    number(model.nominalVoltageV()),
                                    number(ah),
                                    number(product.setScale(0, RoundingMode.HALF_UP)),
                                    number(wh)));
        else if (product.compareTo(LARGEST_WH) > 0) tooLarge(product);
    }

    private void milliampere(BigDecimal ah) {
        say(
                UNIT_MISMATCH,
                "ratedCapacityAh",
                "%s looks like milliampere-hours (mAh). In ampere-hours it is %s."
                        .formatted(number(ah), number(ah.divide(THOUSAND, MathContext.DECIMAL64))));
    }

    private void tooLarge(BigDecimal wh) {
        say(
                OUT_OF_RANGE,
                "ratedCapacityAh",
                "This battery would hold %s kWh, more than any drone carries. Look at the units again."
                        .formatted(
                                number(
                                        wh.divide(THOUSAND, MathContext.DECIMAL64)
                                                .setScale(0, RoundingMode.HALF_UP))));
    }

    private void voltages() {
        BigDecimal nominal = model.nominalVoltageV();
        if (model.minimumVoltageV() != null && model.minimumVoltageV().compareTo(nominal) >= 0)
            say(
                    OUT_OF_RANGE,
                    "minimumVoltageV",
                    "The lowest voltage must be below the nominal voltage of %s V."
                            .formatted(number(nominal)));
        if (model.maximumVoltageV() != null && model.maximumVoltageV().compareTo(nominal) <= 0)
            say(
                    OUT_OF_RANGE,
                    "maximumVoltageV",
                    "The highest voltage must be above the nominal voltage of %s V."
                            .formatted(number(nominal)));
    }

    private void cells() {
        if (model.cellsInSeries() == null) return;
        BigDecimal each =
                model.nominalVoltageV()
                        .divide(new BigDecimal(model.cellsInSeries()), 2, RoundingMode.HALF_UP);
        if (!between(each, VOLTS_PER_CELL[0], VOLTS_PER_CELL[1]))
            say(
                    OUT_OF_RANGE,
                    "cellsInSeries",
                    "With %d cells in a row, each cell would have %s V. A lithium cell has about 3.7 V."
                            .formatted(model.cellsInSeries(), number(each)));
    }

    private void weight() {
        if (model.massKg() == null || !found.isEmpty()) return; // one slip at a time
        BigDecimal wh = PassportFields.energyWh(model);
        BigDecimal each = wh.divide(model.massKg(), MathContext.DECIMAL64);
        if (between(each, WH_PER_KG[0], WH_PER_KG[1])) return;
        BigDecimal ah = model.ratedCapacityAh();
        if (model.ratedEnergyWh() == null
                && ah.compareTo(THOUSAND) >= 0
                && between(times(each, "0.001"), WH_PER_KG[0], WH_PER_KG[1])) milliampere(ah);
        else if (between(each.multiply(THOUSAND), WH_PER_KG[0], WH_PER_KG[1]))
            say(
                    UNIT_MISMATCH,
                    "massKg",
                    "%s looks like grams. In kilograms it is %s."
                            .formatted(
                                    number(model.massKg()),
                                    number(
                                            model.massKg()
                                                    .divide(THOUSAND, MathContext.DECIMAL64))));
        else
            say(
                    OUT_OF_RANGE,
                    "massKg",
                    "That would be %s Wh for each kilogram. Lithium packs have between %s and %s. Look at the weight and the energy again."
                            .formatted(
                                    number(each.setScale(0, RoundingMode.HALF_UP)),
                                    number(WH_PER_KG[0]),
                                    number(WH_PER_KG[1])));
    }

    private void passport() {
        PublicFields open = model.publicFields();
        if (open == null) return;
        if (open.voltageTemperatureRange() != null)
            range(
                    "voltageTemperatureRange",
                    open.voltageTemperatureRange().minimumC(),
                    open.voltageTemperatureRange().maximumC());
        if (open.storageTemperature() != null)
            range(
                    "storageTemperature",
                    open.storageTemperature().minimumC(),
                    open.storageTemperature().maximumC());
        if (open.roundTripEfficiency() != null
                && open.roundTripEfficiency().halfLifePercent() != null
                && open.roundTripEfficiency()
                                .halfLifePercent()
                                .compareTo(open.roundTripEfficiency().initialPercent())
                        > 0)
            say(
                    OUT_OF_RANGE,
                    "publicFields.roundTripEfficiency",
                    "A battery does not get better with age. Look at the two numbers again.");
        shares("materialComposition", open.materialComposition());
        shares("hazardousSubstances", open.hazardousSubstances());
    }

    private void range(String field, BigDecimal lowest, BigDecimal highest) {
        if (lowest.compareTo(highest) >= 0)
            say(
                    OUT_OF_RANGE,
                    "publicFields." + field,
                    "The lowest temperature must be below the highest one.");
    }

    private void shares(String field, List<PublicFields.Substance> list) {
        if (list == null) return;
        BigDecimal together =
                list.stream()
                        .map(PublicFields.Substance::sharePercent)
                        .filter(Objects::nonNull)
                        .reduce(BigDecimal.ZERO, BigDecimal::add);
        if (together.compareTo(new BigDecimal("100.5")) > 0)
            say(
                    OUT_OF_RANGE,
                    "publicFields." + field,
                    "All shares together are %s%%. They can be 100%% at most."
                            .formatted(number(together)));
    }

    private void sources(LocalDate today) {
        Map<String, Object> filled = values(model);
        filled.forEach((field, value) -> {
            if (value instanceof Record group && empty(group))
                say(VALUE_MISSING, field, "Nothing is filled in here.");
        });
        Set<String> values = filled.keySet();
        Set<String> known = new HashSet<>();
        for (int i = 0; i < model.sources().size(); i++) {
            SourcedValue source = model.sources().get(i);
            String at = "sources." + i;
            if (!values.contains(source.field()))
                say(
                        BAD_REQUEST,
                        at + ".field",
                        "There is a source for %s, but no such value.".formatted(source.field()));
            else if (!known.add(source.field()))
                say(
                        BAD_REQUEST,
                        at + ".field",
                        "%s has two sources. Keep the better one.".formatted(source.field()));
            if (source.readOn().isAfter(today))
                say(FUTURE_OBSERVATION, at + ".readOn", "This day lies in the future.");
        }
        for (String value : values)
            if (!known.contains(value))
                say(
                        SOURCE_REQUIRED,
                        value,
                        "Say where this stands: the document, the words of the maker, and the day on which somebody read it.");
    }

    /** Every value that somebody filled in, by the name that its source uses. The EU class is not a value of the maker. */
    public static Map<String, Object> values(BatteryModel model) {
        Map<String, Object> all = new LinkedHashMap<>();
        all.put("ratedCapacityAh", model.ratedCapacityAh());
        all.put("nominalVoltageV", model.nominalVoltageV());
        all.put("minimumVoltageV", model.minimumVoltageV());
        all.put("maximumVoltageV", model.maximumVoltageV());
        all.put("ratedEnergyWh", model.ratedEnergyWh());
        all.put("massKg", model.massKg());
        all.put("maximumDischargeA", model.maximumDischargeA());
        all.put("expectedCycles", model.expectedCycles());
        all.put("cellsInSeries", model.cellsInSeries());
        all.put("chemistry", model.chemistry());
        put(all, "publicFields.", model.publicFields());
        put(all, "restrictedFields.", model.restrictedFields());
        all.values().removeIf(Objects::isNull);
        return all;
    }

    private static boolean empty(Record group) {
        return contents(group).values().stream().allMatch(Objects::isNull);
    }

    private static void put(Map<String, Object> all, String under, Record fields) {
        if (fields != null) contents(fields).forEach((name, value) -> all.put(under + name, value));
    }

    private static Map<String, Object> contents(Record record) {
        Map<String, Object> all = new LinkedHashMap<>();
        for (RecordComponent component : record.getClass().getRecordComponents())
            try {
                all.put(component.getName(), component.getAccessor().invoke(record));
            } catch (ReflectiveOperationException impossible) {
                throw new IllegalStateException(impossible);
            }
        return all;
    }

    private static boolean between(BigDecimal value, BigDecimal lowest, BigDecimal highest) {
        return value.compareTo(lowest) >= 0 && value.compareTo(highest) <= 0;
    }

    private static BigDecimal times(BigDecimal value, String factor) {
        return value.multiply(new BigDecimal(factor));
    }

    /** 41000 is "41,000" and 41.0000 is "41". */
    static String number(BigDecimal value) {
        return String.format(Locale.ENGLISH, "%,.3f", value).replaceFirst("\\.?0+$", "");
    }
}
