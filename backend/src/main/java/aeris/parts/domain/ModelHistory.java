package aeris.parts.domain;

import aeris.parts.api.BatteryModel.How;
import aeris.parts.api.BatteryModel.Was;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.JsonNode;

/** Compares two states of a model, as the database keeps them, and says what is different. */
public final class ModelHistory {
    private static final int LONGEST_WORD = 120;

    /** The columns of battery_model and their names outside, in the order in which people read them. */
    private static final Map<String, String> NAMES = new LinkedHashMap<>();

    static {
        NAMES.put("rated_capacity_ah", "ratedCapacityAh");
        NAMES.put("nominal_voltage_v", "nominalVoltageV");
        NAMES.put("minimum_voltage_v", "minimumVoltageV");
        NAMES.put("maximum_voltage_v", "maximumVoltageV");
        NAMES.put("rated_energy_wh", "ratedEnergyWh");
        NAMES.put("mass_kg", "massKg");
        NAMES.put("maximum_discharge_a", "maximumDischargeA");
        NAMES.put("expected_cycles", "expectedCycles");
        NAMES.put("cells_in_series", "cellsInSeries");
        NAMES.put("chemistry", "chemistry");
        NAMES.put("eu_battery_class", "euBatteryClass");
    }

    private ModelHistory() {}

    /** Empty when nothing that a person can see is different. */
    public static List<Was> changed(JsonNode before, JsonNode after) {
        Map<String, JsonNode> old = values(before);
        Map<String, JsonNode> now = values(after);
        Set<String> all = new LinkedHashSet<>(old.keySet());
        all.addAll(now.keySet());
        List<Was> found = new ArrayList<>();
        for (String field : all)
            if (!same(old.get(field), now.get(field)))
                found.add(
                        new Was(
                                field,
                                !old.containsKey(field)
                                        ? How.ADDED
                                        : now.containsKey(field) ? How.CHANGED : How.REMOVED,
                                word(field, old.get(field))));
        // Only another edition of the data sheet, with the same values.
        if (found.isEmpty() && !same(before.path("sources"), after.path("sources")))
            found.add(new Was("sources", How.CHANGED, null));
        return found;
    }

    private static Map<String, JsonNode> values(JsonNode state) {
        Map<String, JsonNode> all = new LinkedHashMap<>();
        for (String name : List.of("code", "name", "maker", "makerPartNumber"))
            put(all, name, state.path("type").path(name));
        NAMES.forEach((column, name) -> put(all, name, state.path(column)));
        state.path("public_fields")
                .properties()
                .forEach(f -> put(all, "publicFields." + f.getKey(), f.getValue()));
        state.path("restricted_fields")
                .properties()
                .forEach(f -> put(all, "restrictedFields." + f.getKey(), f.getValue()));
        return all;
    }

    private static void put(Map<String, JsonNode> all, String name, JsonNode value) {
        if (!value.isMissingNode() && !value.isNull()) all.put(name, value);
    }

    /** 41 and 41.0000 are the same. */
    private static boolean same(JsonNode one, JsonNode other) {
        if (one == null || other == null) return one == other;
        return one.equals(
                (a, b) ->
                        a.isNumber() && b.isNumber()
                                ? a.decimalValue().compareTo(b.decimalValue())
                                : a.equals(b) ? 0 : 1,
                other);
    }

    /** The old value of a restricted field stays inside: whoever reads this list may be a stranger. */
    private static String word(String field, JsonNode value) {
        if (value == null || field.startsWith("restrictedFields.") || value.isContainer())
            return null;
        String word =
                value.isNumber()
                        ? value.decimalValue().stripTrailingZeros().toPlainString()
                        : value.asString();
        return word.length() > LONGEST_WORD ? null : word;
    }
}
