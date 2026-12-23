package aeris.passport.domain;

import static aeris.evidence.api.ModelDocument.Kind.*;

import aeris.assessment.api.Health;
import aeris.evidence.api.ModelDocument.Kind;
import aeris.parts.api.BatteryModel;
import aeris.parts.api.PublicFields;
import aeris.parts.api.PublicFields.Substance;
import aeris.parts.api.RestrictedFields;
import aeris.parts.api.RestrictedFields.SparePart;
import aeris.passport.domain.BatteryFacts.Document;
import aeris.passport.domain.BatteryFacts.Reading;
import java.math.BigDecimal;
import java.math.MathContext;
import java.net.URI;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

/**
 * Fills in the seven official forms with what AERIS knows about one battery. Nothing is invented on the way: a value
 * whose meaning does not fit exactly stays out, and the page says that it is missing. docs/battery-passport-fields.md tells
 * which ones and why.
 */
public final class OfficialPassport {
    private static final List<OfficialForm> FORMS =
            IntStream.rangeClosed(1, 7).mapToObj(OfficialForm::part).toList();

    private static final BigDecimal THOUSAND = new BigDecimal(1000);
    private static final BigDecimal HUNDRED = new BigDecimal(100);

    private OfficialPassport() {}

    /** All seven forms, in their order. A form in which nothing is known has no elements. */
    public static List<OfficialForm.Filled> of(BatteryFacts battery) {
        List<Map<String, Object>> values =
                List.of(
                        nameplate(battery),
                        documents(battery),
                        footprint(battery),
                        technicalData(battery),
                        condition(battery),
                        materials(battery),
                        circularity(battery));
        return IntStream.range(0, FORMS.size())
                .mapToObj(i -> {
                    OfficialForm form = FORMS.get(i);
                    return form.fill(battery.address() + "#" + form.name(), values.get(i));
                })
                .toList();
    }

    private static Map<String, Object> nameplate(BatteryFacts b) {
        List<PublicFields.Marking> markings = open(b).markings();
        return known(
                "URIOfTheProduct", b.address(),
                "ManufacturerName", b.type().maker().isBlank() ? null : b.type().maker(),
                "SerialNumber", b.numbers().isEmpty() ? null : b.numbers().getFirst(),
                // The law asks for the month. The form wants a day, so it gets the first one.
                "DateOfManufacture", b.madeIn(),
                "DateOfPuttingIntoService", b.firstUse(),
                "LifeCycleStage",
                        b.status() == null
                                ? null
                                : switch (b.status()) {
                                    case ORIGINAL -> "Original";
                                    case REPURPOSED -> "Repurposed";
                                    case REUSED -> "Re-used";
                                    case REMANUFACTURED -> "Remanufactured";
                                    case WASTE -> "Waste";
                                },
                "Markings",
                        markings == null
                                ? null
                                : markings.stream()
                                        .map(m ->
                                                known(
                                                        "MarkingName",
                                                        switch (m) {
                                                            case SEPARATE_COLLECTION ->
                                                                    "Separate collection";
                                                            case CADMIUM -> "Cd";
                                                            case LEAD -> "Pb";
                                                        }))
                                        .toList(),
                "EUDeclarationOfConformity", named(b, DECLARATION_OF_CONFORMITY),
                "ResultsOfTestReportsProvingCompliance", named(b, TEST_REPORT));
    }

    /** The kinds of documents have numbers in VDI 2770, which the form asks for. */
    private static Map<String, Object> documents(BatteryFacts b) {
        String site = URI.create(b.address()).resolve("/").toString();
        return known(
                "Documents",
                b.documents().stream()
                        .map(d -> {
                            String[] kind = kindOf(d.kind());
                            return known(
                                    "DocumentClassifications",
                                            List.of(
                                                    known(
                                                            "ClassId", kind[0],
                                                            "ClassName", kind[1],
                                                            "ClassificationSystem",
                                                                    "VDI 2770 Blatt 1:2020")),
                                    "DocumentIds",
                                            List.of(
                                                    known(
                                                            "DocumentDomainId",
                                                            site,
                                                            "DocumentIdentifier",
                                                            d.file(),
                                                            "DocumentIsPrimary",
                                                            true)),
                                    "DocumentVersions",
                                            List.of(
                                                    known(
                                                            "Title", d.name(),
                                                            "DigitalFiles",
                                                                    List.of(
                                                                            Map.of(
                                                                                    "contentType",
                                                                                    d.mediaType(),
                                                                                    "value",
                                                                                    site
                                                                                            + "files/"
                                                                                            + d
                                                                                                    .file())))));
                        })
                        .toList());
    }

    private static String[] kindOf(Kind kind) {
        return switch (kind) {
            case DECLARATION_OF_CONFORMITY, TEST_REPORT, DUE_DILIGENCE ->
                    new String[] {"02-04", "Certificates, declarations"};
            case SAFETY -> new String[] {"03-03", "General safety"};
            case DISMANTLING -> new String[] {"03-05", "Repair"};
            case SPARE_PARTS -> new String[] {"03-06", "Spare parts"};
            case WASTE_INFORMATION -> new String[] {"03-01", "Commissioning, de-commissioning"};
            case OTHER -> new String[] {"02-01", "Technical specification"};
        };
    }

    private static Map<String, Object> footprint(BatteryFacts b) {
        PublicFields.CarbonFootprint footprint = open(b).carbonFootprint();
        if (footprint == null) return Map.of();
        return known(
                "ProductCarbonFootprints",
                List.of(
                        known(
                                "PcfCO2eq", footprint.kgCo2ePerKwh(),
                                "ReferenceImpactUnitForCalculation", "kWh",
                                "QuantityOfMeasureForCalculation", 1,
                                "PerformanceClass", footprint.performanceClass(),
                                "WebLinkToPublicCarbonFootprintStudy", one(footprint.studyUrl()))));
    }

    private static final Pattern C_RATE = Pattern.compile("(\\d{1,2}(?:\\.\\d{1,3})?) ?C");

    private static Map<String, Object> technicalData(BatteryFacts b) {
        BatteryModel model = b.type().battery();
        if (model == null) return Map.of();
        PublicFields open = open(b);
        PublicFields.Resistance resistance = open.internalResistance();
        PublicFields.Efficiency efficiency = open.roundTripEfficiency();
        PublicFields.Storage storage = open.storageTemperature();
        PublicFields.Power power = open.originalPower();
        Matcher rate =
                C_RATE.matcher(open.cycleLifeCRate() == null ? "" : open.cycleLifeCRate().strip());
        return known(
                "GeneralInformation",
                known(
                        "ManufacturerName",
                        b.type().maker().isBlank() ? null : b.type().maker(),
                        "BatteryCategory",
                        switch (model.euBatteryClass()) {
                            case EV, LMT, INDUSTRIAL ->
                                    model.euBatteryClass().name().toLowerCase(Locale.ROOT);
                            case PORTABLE, SLI, UNKNOWN -> null;
                        },
                        "BatteryMass",
                        model.massKg()),
                "TechnicalPropertyAreas",
                known(
                        "CapacityEnergyVoltage",
                        known(
                                "NominalVoltage", model.nominalVoltageV(),
                                "MinVoltage", model.minimumVoltageV(),
                                "MaxVoltage", model.maximumVoltageV(),
                                "RatedCapacity", model.ratedCapacityAh(),
                                "CapacityFade",
                                        isMeasured(b.health())
                                                ? HUNDRED.subtract(b.health().retentionPercent())
                                                : null),
                        "RoundTripEnergyEfficiency",
                        known(
                                "InitialRoundTripEnergyEfficiency",
                                        efficiency == null ? null : efficiency.initialPercent(),
                                "RoundTripEnergyEfficiencyAt50PercentOfCycleLife",
                                        efficiency == null ? null : efficiency.halfLifePercent()),
                        // The form speaks of ohms.
                        "Resistance",
                        known(
                                "InitialInternalResistanceOnBatteryCellLevel",
                                        resistance == null ? null : ohms(resistance.cellMilliohm()),
                                "InitialInternalResistanceOnBatteryPackLevel",
                                        resistance == null ? null : ohms(resistance.packMilliohm()),
                                "InternalResistanceIncreaseOfBatteryPackLevel",
                                        resistance == null
                                                ? null
                                                : more(
                                                        resistance.packMilliohm(),
                                                        b.measured("PACK_RESISTANCE"))),
                        "PowerCapability",
                        known(
                                "MaximumPermittedBatteryPower",
                                        power == null ? null : power.watts(),
                                "PowerFade",
                                        power == null
                                                ? null
                                                : negative(
                                                        more(
                                                                power.watts(),
                                                                b.measured("POWER_CAPABILITY")))),
                        "Temperature",
                        known(
                                "TemperatureRangeIdleState_LowerBoundary",
                                        storage == null ? null : storage.minimumC(),
                                "TemperatureRangeIdleState_UpperBoundary",
                                        storage == null ? null : storage.maximumC()),
                        "Lifetime",
                        known(
                                "ExpectedNumberOfCycles", model.expectedCycles(),
                                "CapacityThresholdExhaustion", open.exhaustionThresholdPercent(),
                                "CRateOfRelevantCycleLifeTest",
                                        rate.matches() ? new BigDecimal(rate.group(1)) : null)));
    }

    /** What was found out about this one battery, each with the time and with the word that says how. */
    private static Map<String, Object> condition(BatteryFacts b) {
        Map<String, Object> all = new LinkedHashMap<>();
        Map.of(
                        "EnergyThroughput", "ENERGY_THROUGHPUT",
                        "StateOfCharge", "STATE_OF_CHARGE",
                        "CapacityThroughput", "CAPACITY_THROUGHPUT",
                        "NumberOfFullCycles", "CYCLE_COUNT",
                        "RemainingCapacity", "DISCHARGE_CAPACITY",
                        "CurrentSelfDischargingRate", "SELF_DISCHARGE",
                        "RemainingRoundTripEnergyEfficiency", "ROUND_TRIP_EFFICIENCY")
                .forEach((name, property) -> {
                    Reading reading = b.newest().get(property);
                    if (reading != null)
                        all.put(name, dated(name + "Value", reading, reading.value()));
                });
        Reading energy = b.newest().get("DISCHARGE_ENERGY");
        if (energy != null)
            all.put(
                    "RemainingEnergy",
                    dated("RemainingEnergyValue", energy, energy.value().divide(THOUSAND)));
        Reading temperature = b.newest().get("TEMPERATURE_MAX");
        if (temperature != null)
            all.put(
                    "TemperatureInformation",
                    dated("MeasuredTemp", temperature, temperature.value()));
        return all;
    }

    private static Map<String, Object> dated(String name, Reading reading, BigDecimal value) {
        return known(
                name,
                value,
                "LastUpdate",
                reading.at().truncatedTo(ChronoUnit.SECONDS),
                OfficialForm.BASIS,
                reading.basis().name());
    }

    private static Map<String, Object> materials(BatteryFacts b) {
        BatteryModel model = b.type().battery();
        if (model == null) return Map.of();
        PublicFields open = open(b);
        List<String> critical =
                open.criticalRawMaterials() == null
                        ? List.of()
                        : open.criticalRawMaterials().stream()
                                .map(m -> m.toLowerCase(Locale.ROOT))
                                .toList();
        String[] chemistry =
                model.chemistry() == null
                        ? null
                        : switch (model.chemistry()) {
                            case LI_ION_NMC ->
                                    new String[] {"NMC", "Lithium nickel manganese cobalt oxide"};
                            case LI_ION_NCA ->
                                    new String[] {"NCA", "Lithium nickel cobalt aluminium oxide"};
                            case LFP -> new String[] {"LFP", "Lithium iron phosphate"};
                            case LIPO -> new String[] {"LiPo", "Lithium-ion polymer"};
                            case LIHV -> new String[] {"LiHV", "Lithium-ion polymer, high voltage"};
                            case SEMI_SOLID ->
                                    new String[] {
                                        "Semi-solid", "Lithium-ion with a semi-solid electrolyte"
                                    };
                            case OTHER -> null;
                        };
        return known(
                "BatteryChemistry",
                        chemistry == null
                                ? null
                                : known("ShortName", chemistry[0], "ClearName", chemistry[1]),
                "BatteryMaterials",
                        open.materialComposition() == null
                                ? null
                                : open.materialComposition().stream()
                                        .map(s ->
                                                known(
                                                        "BatteryMaterialIdentifier", s.casNumber(),
                                                        "BatteryMaterialName", s.name(),
                                                        "BatteryMaterialMass",
                                                                mass(s, model.massKg()),
                                                        "IsCriticalRawMaterial",
                                                                critical.stream()
                                                                        .anyMatch(
                                                                                s.name()
                                                                                                .toLowerCase(
                                                                                                        Locale
                                                                                                                .ROOT)
                                                                                        ::contains)))
                                        .toList(),
                "HazardousSubstances",
                        open.hazardousSubstances() == null
                                ? null
                                : open.hazardousSubstances().stream()
                                        .map(s ->
                                                known(
                                                        "HazardousSubstanceName", s.name(),
                                                        "HazardousSubstanceConcentration",
                                                                s.sharePercent(),
                                                        "HazardousSubstanceIdentifier",
                                                                s.casNumber()))
                                        .toList());
    }

    private static BigDecimal mass(Substance substance, BigDecimal all) {
        return substance.sharePercent() == null || all == null
                ? null
                : all.multiply(substance.sharePercent()).divide(HUNDRED, MathContext.DECIMAL32);
    }

    private static Map<String, Object> circularity(BatteryFacts b) {
        PublicFields open = open(b);
        BatteryModel model = b.type().battery();
        RestrictedFields inside = model == null ? null : model.restrictedFields();
        List<?> waste = named(b, WASTE_INFORMATION);
        return known(
                "DismantlingAndRemovalInformation",
                named(b, DISMANTLING),
                "SparePartSources",
                inside == null || inside.spareParts() == null
                        ? null
                        : suppliers(inside.spareParts()),
                "SafetyMeasures",
                known(
                        "SafetyInstructions", named(b, SAFETY),
                        "ExtinguishingAgents", one(open.extinguishingAgent())),
                "EndOfLifeInformation",
                known(
                        "WastePrevention",
                        waste,
                        "SeparateCollection",
                        waste,
                        "InformationOnCollection",
                        waste),
                "RenewableContent",
                open.renewableContentPercent());
    }

    /** One entry for each supplier, with everything that one can get there. */
    private static List<Map<String, Object>> suppliers(List<SparePart> parts) {
        return parts.stream()
                .filter(p -> p.supplier() != null)
                .collect(
                        Collectors.groupingBy(
                                SparePart::supplier, LinkedHashMap::new, Collectors.toList()))
                .entrySet()
                .stream()
                .map(supplier -> {
                    String contact =
                            supplier.getValue().stream()
                                    .map(SparePart::contact)
                                    .filter(Objects::nonNull)
                                    .findFirst()
                                    .orElse("");
                    return known(
                            "NameOfSupplier",
                            supplier.getKey(),
                            "EmailAddressOfSupplier",
                            contact.contains("@") ? known("EmailAddress", contact) : null,
                            "SupplierWebAddress",
                            contact.startsWith("http") ? contact : null,
                            "Components",
                            supplier.getValue().stream()
                                    .map(p -> known("PartName", p.name(), "PartNumber", p.number()))
                                    .toList());
                })
                .toList();
    }

    /** The names of the documents of one kind. The documents themselves stand in the second form. */
    private static List<?> named(BatteryFacts b, Kind kind) {
        return b.documents().stream().filter(d -> d.kind() == kind).map(Document::file).toList();
    }

    private static PublicFields open(BatteryFacts b) {
        BatteryModel model = b.type().battery();
        return model == null || model.publicFields() == null
                ? PublicFields.NOTHING
                : model.publicFields();
    }

    private static boolean isMeasured(Health health) {
        return health != null && health.status() == Health.Status.VALID && !health.simulated();
    }

    private static BigDecimal ohms(BigDecimal milliohms) {
        return milliohms == null ? null : milliohms.divide(THOUSAND);
    }

    /** How many per cent more than at the beginning. */
    private static BigDecimal more(BigDecimal before, Reading now) {
        return before == null || now == null
                ? null
                : now.value()
                        .subtract(before)
                        .multiply(HUNDRED)
                        .divide(before, 1, java.math.RoundingMode.HALF_UP);
    }

    private static BigDecimal negative(BigDecimal value) {
        return value == null ? null : value.negate();
    }

    private static List<?> one(Object value) {
        return value == null ? null : List.of(value);
    }

    /** Names and values, one after the other. What is not known is not in it, and nothing known at all is nothing. */
    private static Map<String, Object> known(Object... namesAndValues) {
        Map<String, Object> all = new LinkedHashMap<>();
        for (int i = 0; i < namesAndValues.length; i += 2)
            if (namesAndValues[i + 1] != null)
                all.put((String) namesAndValues[i], namesAndValues[i + 1]);
        return all.keySet().stream().allMatch(OfficialForm.BASIS::equals) ? null : all;
    }
}
