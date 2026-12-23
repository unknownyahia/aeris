package aeris.parts.domain;

import static aeris.parts.api.BatteryModel.How.*;
import static org.junit.jupiter.api.Assertions.assertEquals;

import aeris.parts.api.BatteryModel.Was;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;

class ModelHistoryTest {
    private static final ObjectMapper JSON = new ObjectMapper();

    private static List<Was> changed(String before, String after) {
        return ModelHistory.changed(JSON.readTree(before), JSON.readTree(after));
    }

    @Test
    void onlyWhatIsDifferentIsNamedWithItsOldValue() {
        assertEquals(
                List.of(
                        new Was("ratedCapacityAh", CHANGED, "40"),
                        new Was("chemistry", ADDED, null)),
                changed(
                        "{\"rated_capacity_ah\": 40.0000, \"mass_kg\": 14.700, \"chemistry\": null}",
                        "{\"rated_capacity_ah\": 41.0000, \"mass_kg\": 14.7, \"chemistry\": \"LIPO\"}"));
        assertEquals(
                List.of(
                        new Was("name", CHANGED, "Halden HX-4"),
                        new Was("expectedCycles", REMOVED, "1000")),
                changed(
                        "{\"type\": {\"name\": \"Halden HX-4\"}, \"expected_cycles\": 1000}",
                        "{\"type\": {\"name\": \"Halden HX-41\"}}"));
    }

    @Test
    void fieldsOfThePassportAreComparedOneByOne() {
        assertEquals(
                List.of(
                        new Was("publicFields.warranty", CHANGED, "12 months"),
                        new Was("publicFields.originalPower", CHANGED, null),
                        new Was("restrictedFields.safetyMeasures", REMOVED, null)),
                changed(
                        "{\"public_fields\": {\"warranty\": \"12 months\", \"wasteUrl\": \"https://a.example/\", \"originalPower\": {\"watts\": 5000}}, \"restricted_fields\": {\"safetyMeasures\": \"secret steps\"}}",
                        "{\"public_fields\": {\"warranty\": \"24 months\", \"wasteUrl\": \"https://a.example/\", \"originalPower\": {\"watts\": 6000}}, \"restricted_fields\": {}}"));
        assertEquals(
                List.of(),
                changed(
                        "{\"public_fields\": {\"originalPower\": {\"watts\": 5000}}}",
                        "{\"public_fields\": {\"originalPower\": {\"watts\": 5000.0}}}"));
    }

    @Test
    void anotherDocumentAloneIsAChangeToo() {
        assertEquals(
                List.of(new Was("sources", CHANGED, null)),
                changed(
                        "{\"mass_kg\": 1, \"sources\": [{\"field\": \"massKg\", \"document\": \"First edition\"}]}",
                        "{\"mass_kg\": 1, \"sources\": [{\"field\": \"massKg\", \"document\": \"Second edition\"}]}"));
        assertEquals(List.of(), changed("{\"saved_at\": \"a\"}", "{\"saved_at\": \"b\"}"));
    }
}
