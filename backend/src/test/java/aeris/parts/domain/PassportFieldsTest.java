package aeris.parts.domain;

import static org.junit.jupiter.api.Assertions.*;

import aeris.parts.api.BatteryModel;
import aeris.parts.api.BatteryModel.Audience;
import aeris.parts.api.BatteryModel.BatteryClass;
import aeris.parts.api.BatteryModel.Chemistry;
import aeris.parts.api.BatteryModel.Fields;
import aeris.parts.domain.PassportFields.Model;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

class PassportFieldsTest {
    private static BatteryModel facts(BatteryClass battery, String energyWh) {
        return new BatteryModel(
                Chemistry.LIPO,
                14,
                new BigDecimal("51.8"),
                new BigDecimal("42"),
                new BigDecimal("58.8"),
                new BigDecimal("41"),
                energyWh == null ? null : new BigDecimal(energyWh),
                new BigDecimal("14.7"),
                null,
                1000,
                battery,
                null,
                null,
                List.of(),
                null,
                null);
    }

    private static List<Fields> of(BatteryClass battery, String energyWh, String... documents) {
        return PassportFields.of(
                new Model(
                        "Halden",
                        "HX-41",
                        facts(battery, energyWh),
                        Set.of(documents),
                        Set.of("TEST_REPORT")));
    }

    private static int total(List<Fields> groups, Audience audience) {
        return groups.stream()
                .filter(g -> g.access() == audience)
                .findFirst()
                .orElseThrow()
                .total();
    }

    @Test
    void theListIsTheOneInTheKit() throws IOException {
        String kit = Files.readString(Path.of("../docs/battery-passport-fields.md"));
        String model = kit.substring(kit.indexOf("## 1. Public"), kit.indexOf("## 4. "));
        List<Integer> numbers =
                Pattern.compile("(?m)^\\| (\\d+) \\|")
                        .matcher(model)
                        .results()
                        .map(r -> Integer.valueOf(r.group(1)))
                        // Batch or serial number, place and month belong to one battery.
                        .filter(n -> n < 4 || n > 6)
                        .toList();
        assertEquals(32, numbers.size());
        assertEquals(numbers, PassportFields.numbers());
    }

    @Test
    void everyClassAsksForItsOwnFields() {
        assertEquals(26, total(of(BatteryClass.INDUSTRIAL, "2124"), Audience.PUBLIC));
        assertEquals(26, total(of(BatteryClass.LMT, "500"), Audience.PUBLIC));
        assertEquals(27, total(of(BatteryClass.EV, "2124"), Audience.PUBLIC));
        assertEquals(26, total(of(BatteryClass.UNKNOWN, "2124"), Audience.PUBLIC));
        for (BatteryClass battery :
                List.of(BatteryClass.INDUSTRIAL, BatteryClass.EV, BatteryClass.UNKNOWN)) {
            assertEquals(4, total(of(battery, "2124"), Audience.LEGITIMATE_INTEREST));
            assertEquals(1, total(of(battery, "2124"), Audience.AUTHORITY));
        }
        assertTrue(missing(BatteryClass.EV).contains("exhaustionThreshold"));
        assertFalse(missing(BatteryClass.INDUSTRIAL).contains("exhaustionThreshold"));
        // The class itself is missing while nobody has decided it.
        assertTrue(missing(BatteryClass.UNKNOWN).contains("category"));
        assertFalse(missing(BatteryClass.INDUSTRIAL).contains("category"));
    }

    private static List<String> missing(BatteryClass battery) {
        return of(battery, "2124").getFirst().missing();
    }

    @Test
    void someBatteriesNeedNoPassport() {
        assertEquals(List.of(), of(BatteryClass.PORTABLE, "2124"));
        assertEquals(List.of(), of(BatteryClass.SLI, "2124"));
        assertEquals(List.of(), of(BatteryClass.INDUSTRIAL, "2000"), "not above 2 kWh");
        assertEquals(3, of(BatteryClass.INDUSTRIAL, "2000.1").size());
        assertEquals(3, of(BatteryClass.INDUSTRIAL, null).size(), "51.8 V times 41 Ah");
    }

    @Test
    void whatIsFilledCounts() {
        Fields open = of(BatteryClass.INDUSTRIAL, "2124").getFirst();
        // Class, model number, weight, capacity, chemistry, rated capacity and voltages.
        assertEquals(7, open.filled());
        assertEquals(open.total(), open.filled() + open.missing().size());
        assertEquals(
                "manufacturer", open.missing().getFirst(), "the name alone is not the address");
        assertTrue(open.missing().contains("expectedLife"), "cycles without the test they mean");
        assertTrue(open.missing().contains("declarationOfConformity"));
        Fields with = of(BatteryClass.INDUSTRIAL, "2124", "DECLARATION_OF_CONFORMITY").getFirst();
        assertEquals(8, with.filled());
        assertEquals(
                1,
                of(BatteryClass.INDUSTRIAL, "2124").getLast().filled(),
                "a test report counts although nobody may open it");
    }
}
