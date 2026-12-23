package aeris.parts.domain;

import static org.junit.jupiter.api.Assertions.*;

import aeris.parts.api.BatteryModel;
import aeris.parts.api.BatteryModel.BatteryClass;
import aeris.parts.api.BatteryModel.SourcedValue;
import aeris.parts.api.PublicFields;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal.Mistake;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

class BatteryModelCheckTest {
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 23);

    private static BigDecimal n(String value) {
        return value == null ? null : new BigDecimal(value);
    }

    /** A model with a source for everything that is filled in. */
    private static BatteryModel model(
            String volts, String ah, String wh, String kg, Integer cells, PublicFields open) {
        return model(volts, ah, wh, kg, cells, null, null, open);
    }

    private static BatteryModel model(
            String volts,
            String ah,
            String wh,
            String kg,
            Integer cells,
            String lowest,
            String highest,
            PublicFields open) {
        BatteryModel bare =
                with(volts, ah, wh, kg, cells, lowest, highest, open, new ArrayList<>());
        List<SourcedValue> sources =
                BatteryModelCheck.values(bare).keySet().stream()
                        .map(BatteryModelCheckTest::source)
                        .toList();
        return with(volts, ah, wh, kg, cells, lowest, highest, open, sources);
    }

    private static BatteryModel with(
            String volts,
            String ah,
            String wh,
            String kg,
            Integer cells,
            String lowest,
            String highest,
            PublicFields open,
            List<SourcedValue> sources) {
        return new BatteryModel(
                null,
                cells,
                n(volts),
                n(lowest),
                n(highest),
                n(ah),
                n(wh),
                n(kg),
                null,
                null,
                BatteryClass.UNKNOWN,
                open,
                null,
                sources,
                null,
                null);
    }

    private static SourcedValue source(String field) {
        return new SourcedValue(
                field, "Data sheet, page 2", "as written", "https://halden.example/a.pdf", TODAY);
    }

    private static List<Mistake> check(BatteryModel model) {
        return BatteryModelCheck.mistakes(model, TODAY);
    }

    private static void only(ErrorCode code, String field, String words, BatteryModel model) {
        List<Mistake> found = check(model);
        assertEquals(1, found.size(), found::toString);
        assertEquals(code, found.getFirst().code());
        assertEquals(field, found.getFirst().field());
        assertTrue(found.getFirst().detail().contains(words), () -> found.getFirst().detail());
    }

    @Test
    void aRealDataSheetIsFine() {
        assertEquals(List.of(), check(model("52", "41", null, "14.7", null, null)));
        assertEquals(List.of(), check(model("51.8", "41", "2124", "14.7", 14, "42", "58.8", null)));
        assertEquals(List.of(), check(model("44.4", "5", "222", "1.35", 12, null)));
    }

    @Test
    void milliampereHoursAreNoticedWithAndWithoutTheEnergy() {
        String help = "41,000 looks like milliampere-hours (mAh). In ampere-hours it is 41.";
        only(
                ErrorCode.UNIT_MISMATCH,
                "ratedCapacityAh",
                help,
                model("52", "41000", "2132", "14.7", null, null));
        only(
                ErrorCode.UNIT_MISMATCH,
                "ratedCapacityAh",
                help,
                model("52", "41000", null, null, null, null));
        // A small pack: only its weight gives the slip away.
        only(
                ErrorCode.UNIT_MISMATCH,
                "ratedCapacityAh",
                "In ampere-hours it is 1.5.",
                model("7.4", "1500", null, "0.1", null, null));
    }

    @Test
    void kilowattHoursAndGramsAreNoticed() {
        only(
                ErrorCode.UNIT_MISMATCH,
                "ratedEnergyWh",
                "2.132 looks like kilowatt-hours (kWh). In watt-hours it is 2,132.",
                model("52", "41", "2.132", null, null, null));
        only(
                ErrorCode.UNIT_MISMATCH,
                "massKg",
                "14,700 looks like grams. In kilograms it is 14.7.",
                model("52", "41", "2132", "14700", null, null));
    }

    @Test
    void numbersThatDoNotFitTogetherAreNamed() {
        only(
                ErrorCode.OUT_OF_RANGE,
                "ratedEnergyWh",
                "52 V times 41 Ah is 2,132 Wh, and 3,000 Wh does not fit.",
                model("52", "41", "3000", null, null, null));
        only(
                ErrorCode.OUT_OF_RANGE,
                "massKg",
                "1,421 Wh for each kilogram",
                model("52", "41", "2132", "1.5", null, null));
        only(
                ErrorCode.OUT_OF_RANGE,
                "cellsInSeries",
                "With 6 cells in a row, each cell would have 8.67 V.",
                model("52", "41", null, null, 6, null));
        only(
                ErrorCode.OUT_OF_RANGE,
                "ratedCapacityAh",
                "would hold 520 kWh",
                model("520", "1000", "520000", null, null, null));
    }

    @Test
    void theVoltagesStandInOrder() {
        only(
                ErrorCode.OUT_OF_RANGE,
                "minimumVoltageV",
                "below the nominal voltage of 52 V",
                model("52", "41", null, null, null, "52", null, null));
        only(
                ErrorCode.OUT_OF_RANGE,
                "maximumVoltageV",
                "above the nominal voltage of 52 V",
                model("52", "41", null, null, null, null, "42", null));
    }

    @Test
    void theEdgesOfTheEnergyRuleAreInside() {
        // 100 V times 10 Ah is 1000 Wh, and ten percent more or less is still fine.
        assertEquals(List.of(), check(model("100", "10", "900", null, null, null)));
        assertEquals(List.of(), check(model("100", "10", "1100", null, null, null)));
        assertEquals(1, check(model("100", "10", "899.9", null, null, null)).size());
        assertEquals(1, check(model("100", "10", "1100.1", null, null, null)).size());
    }

    @Test
    void everyValueNeedsExactlyOneSource() {
        BatteryModel bare = with("52", "41", null, "14.7", null, null, null, null, List.of());
        assertEquals(
                List.of("ratedCapacityAh", "nominalVoltageV", "massKg"),
                check(bare).stream().map(Mistake::field).toList());
        assertTrue(check(bare).stream().allMatch(m -> m.code() == ErrorCode.SOURCE_REQUIRED));

        List<SourcedValue> sources =
                List.of(
                        source("ratedCapacityAh"),
                        source("nominalVoltageV"),
                        source("nominalVoltageV"),
                        source("expectedCycles"));
        List<Mistake> found = check(with("52", "41", null, null, null, null, null, null, sources));
        assertEquals(
                List.of("sources.2.field", "sources.3.field"),
                found.stream().map(Mistake::field).toList());
    }

    @Test
    void aSourceIsNotReadTomorrow() {
        SourcedValue tomorrow =
                new SourcedValue(
                        "nominalVoltageV",
                        "Data sheet",
                        "52 V",
                        "https://halden.example/",
                        TODAY.plusDays(1));
        only(
                ErrorCode.FUTURE_OBSERVATION,
                "sources.1.readOn",
                "future",
                with(
                        "52",
                        "41",
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        List.of(source("ratedCapacityAh"), tomorrow)));
    }

    @Test
    void fieldsOfThePassportNeedSourcesAndSense() {
        PublicFields cold = fields(null, new PublicFields.Storage(n("40"), n("-20"), null), null);
        only(
                ErrorCode.OUT_OF_RANGE,
                "publicFields.storageTemperature",
                "lowest temperature",
                model("52", "41", null, null, null, cold));

        PublicFields empty = fields(new PublicFields.Resistance(null, null), null, null);
        only(
                ErrorCode.VALUE_MISSING,
                "publicFields.internalResistance",
                "Nothing is filled in",
                model("52", "41", null, null, null, empty));

        PublicFields tooMuch =
                fields(
                        null,
                        null,
                        List.of(
                                new PublicFields.Substance("Nickel", null, n("60")),
                                new PublicFields.Substance("Graphite", null, n("50"))));
        only(
                ErrorCode.OUT_OF_RANGE,
                "publicFields.materialComposition",
                "110%",
                model("52", "41", null, null, null, tooMuch));

        BatteryModel without =
                with(
                        "52",
                        "41",
                        null,
                        null,
                        null,
                        null,
                        null,
                        fields(null, new PublicFields.Storage(n("-20"), n("40"), null), null),
                        List.of(source("ratedCapacityAh"), source("nominalVoltageV")));
        only(ErrorCode.SOURCE_REQUIRED, "publicFields.storageTemperature", "Say where", without);
    }

    private static PublicFields fields(
            PublicFields.Resistance resistance,
            PublicFields.Storage storage,
            List<PublicFields.Substance> materials) {
        return new PublicFields(
                null,
                null,
                null,
                null,
                materials,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                storage,
                null,
                null,
                resistance,
                null,
                null,
                null);
    }
}
