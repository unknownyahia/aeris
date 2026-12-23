package aeris.parts.domain;

import static aeris.parts.api.BatteryModel.Audience.*;

import aeris.parts.api.BatteryModel;
import aeris.parts.api.BatteryModel.Audience;
import aeris.parts.api.BatteryModel.BatteryClass;
import aeris.parts.api.BatteryModel.Fields;
import aeris.parts.api.ModelFacts.EuField;
import aeris.parts.api.PublicFields;
import aeris.parts.api.RestrictedFields;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Set;
import java.util.function.Predicate;

/**
 * What an EU battery passport needs from the model, field by field, in the order of the law. The numbers are those of
 * docs/battery-passport-fields.md. Fields 4 to 6 are missing on purpose: they describe one battery and not its
 * model.
 */
public final class PassportFields {
    /** The regulation asks for a passport only for industrial batteries above 2 kWh. */
    private static final BigDecimal SMALLEST_INDUSTRIAL_WH = new BigDecimal(2000);

    /** `documents` are the kinds of documents that everybody may open, `files` all the others. */
    public record Model(
            String maker,
            String makerPartNumber,
            BatteryModel facts,
            Set<String> documents,
            Set<String> files) {
        private PublicFields open() {
            return facts.publicFields() == null ? PublicFields.NOTHING : facts.publicFields();
        }

        private boolean has(String kind) {
            return documents.contains(kind) || files.contains(kind);
        }

        private RestrictedFields restricted() {
            return facts.restrictedFields() == null
                    ? new RestrictedFields(null, null, null, null)
                    : facts.restrictedFields();
        }
    }

    private enum Field {
        MANUFACTURER(1, PUBLIC, m -> m.open().manufacturer() != null),
        CATEGORY(2, PUBLIC, m -> m.facts().euBatteryClass() != BatteryClass.UNKNOWN),
        MODEL_IDENTIFIER(3, PUBLIC, m -> m.makerPartNumber() != null),
        WEIGHT(7, PUBLIC, m -> m.facts().massKg() != null),
        CAPACITY(
                8,
                PUBLIC,
                m -> m.facts().ratedCapacityAh() != null && m.facts().ratedEnergyWh() != null),
        CHEMISTRY(9, PUBLIC, m -> m.facts().chemistry() != null),
        HAZARDOUS_SUBSTANCES(10, PUBLIC, m -> m.open().hazardousSubstances() != null),
        EXTINGUISHING_AGENT(11, PUBLIC, m -> m.open().extinguishingAgent() != null),
        CRITICAL_RAW_MATERIALS(12, PUBLIC, m -> m.open().criticalRawMaterials() != null),
        MATERIAL_COMPOSITION(13, PUBLIC, m -> m.open().materialComposition() != null),
        CARBON_FOOTPRINT(14, PUBLIC, m -> m.open().carbonFootprint() != null),
        DUE_DILIGENCE(15, PUBLIC, m -> m.documents().contains("DUE_DILIGENCE")),
        RECYCLED_CONTENT(16, PUBLIC, m -> m.open().recycledContent() != null),
        RENEWABLE_CONTENT(17, PUBLIC, m -> m.open().renewableContentPercent() != null),
        RATED_CAPACITY(18, PUBLIC, m -> m.facts().ratedCapacityAh() != null),
        VOLTAGES(
                19,
                PUBLIC,
                m ->
                        m.facts().minimumVoltageV() != null
                                && m.facts().nominalVoltageV() != null
                                && m.facts().maximumVoltageV() != null),
        ORIGINAL_POWER(20, PUBLIC, m -> m.open().originalPower() != null),
        EXPECTED_LIFE(
                21,
                PUBLIC,
                m ->
                        m.facts().expectedCycles() != null
                                && m.open().cycleLifeReferenceTest() != null),
        EXHAUSTION_THRESHOLD(22, PUBLIC, m -> m.open().exhaustionThresholdPercent() != null),
        STORAGE_TEMPERATURE(23, PUBLIC, m -> m.open().storageTemperature() != null),
        WARRANTY(24, PUBLIC, m -> m.open().warranty() != null),
        ROUND_TRIP_EFFICIENCY(25, PUBLIC, m -> m.open().roundTripEfficiency() != null),
        INTERNAL_RESISTANCE(26, PUBLIC, m -> m.open().internalResistance() != null),
        CYCLE_LIFE_C_RATE(27, PUBLIC, m -> m.open().cycleLifeCRate() != null),
        MARKINGS(28, PUBLIC, m -> m.open().markings() != null),
        DECLARATION_OF_CONFORMITY(
                29, PUBLIC, m -> m.documents().contains("DECLARATION_OF_CONFORMITY")),
        WASTE_INFORMATION(
                30,
                PUBLIC,
                m -> m.documents().contains("WASTE_INFORMATION") || m.open().wasteUrl() != null),
        DETAILED_COMPOSITION(
                31, LEGITIMATE_INTEREST, m -> m.restricted().detailedComposition() != null),
        SPARE_PARTS(
                32,
                LEGITIMATE_INTEREST,
                m -> m.has("SPARE_PARTS") || m.restricted().spareParts() != null),
        DISMANTLING(
                33,
                LEGITIMATE_INTEREST,
                m -> m.has("DISMANTLING") || m.restricted().dismantling() != null),
        SAFETY_MEASURES(
                34,
                LEGITIMATE_INTEREST,
                m -> m.has("SAFETY") || m.restricted().safetyMeasures() != null),
        TEST_REPORTS(35, AUTHORITY, m -> m.has("TEST_REPORT"));

        private final int number;
        private final Audience audience;
        private final Predicate<Model> filled;

        Field(int number, Audience audience, Predicate<Model> filled) {
            this.number = number;
            this.audience = audience;
            this.filled = filled;
        }

        /** CARBON_FOOTPRINT is carbonFootprint outside. */
        private String word() {
            StringBuilder word = new StringBuilder();
            for (String part : name().split("_"))
                word.append(
                        word.isEmpty()
                                ? part.toLowerCase(java.util.Locale.ROOT)
                                : part.charAt(0)
                                        + part.substring(1).toLowerCase(java.util.Locale.ROOT));
            return word.toString();
        }
    }

    private PassportFields() {}

    /** Every field, also those that batteries of this class do not need. */
    public static List<EuField> all(Model model) {
        BatteryClass kind = model.facts().euBatteryClass();
        boolean needed = needed(model.facts());
        return Arrays.stream(Field.values())
                .map(f ->
                        new EuField(
                                f.number,
                                f.word(),
                                f.audience,
                                needed
                                        && (f != Field.EXHAUSTION_THRESHOLD
                                                || kind == BatteryClass.EV),
                                f.filled.test(model)))
                .toList();
    }

    /** How ready the model is, by who may see the fields. Empty when batteries of this class need no passport. */
    public static List<Fields> of(Model model) {
        if (!needed(model.facts())) return List.of();
        List<Fields> groups = new ArrayList<>();
        for (Audience audience : Audience.values()) {
            List<EuField> all =
                    all(model).stream().filter(f -> f.needed() && f.access() == audience).toList();
            List<String> missing = all.stream().filter(f -> !f.known()).map(EuField::key).toList();
            groups.add(new Fields(audience, all.size() - missing.size(), all.size(), missing));
        }
        return groups;
    }

    /**
     * Electric vehicles, light transport, and industrial batteries above 2 kWh. While a lawyer has not decided the
     * class, AERIS shows the long list, so nobody is surprised later.
     */
    static boolean needed(BatteryModel facts) {
        return switch (facts.euBatteryClass()) {
            case EV, LMT, UNKNOWN -> true;
            case PORTABLE, SLI -> false;
            case INDUSTRIAL -> energyWh(facts).compareTo(SMALLEST_INDUSTRIAL_WH) > 0;
        };
    }

    /** What the maker says, or volts times ampere-hours when the maker does not say it. */
    static BigDecimal energyWh(BatteryModel facts) {
        return facts.ratedEnergyWh() != null
                ? facts.ratedEnergyWh()
                : facts.nominalVoltageV().multiply(facts.ratedCapacityAh());
    }

    /** The numbers of the fields, so a test can compare them with the list in the kit. */
    static List<Integer> numbers() {
        return Arrays.stream(Field.values()).map(f -> f.number).toList();
    }
}
