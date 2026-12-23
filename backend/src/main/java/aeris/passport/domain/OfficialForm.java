package aeris.passport.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/**
 * One of the seven forms of the official battery passport: a template for a submodel of the Asset Administration Shell,
 * published by the IDTA (contracts/idta-02035). Here it is filled in like a form on paper: every element whose value is
 * known gets it, and every other one is left out. So names, meanings and units always are those of the template.
 */
public final class OfficialForm {
    /**
     * @param submodel what is filled in, as the template wants it
     * @param known how many of the values that the template asks for are there
     * @param missing the ones that are not, as "TechnicalPropertyAreas.Lifetime.ExpectedNumberOfCycles". One that
     *     is missing in every line of a list stands here once
     */
    public record Filled(ObjectNode submodel, int known, List<String> missing) {
        public String name() {
            return submodel.path("idShort").asString();
        }

        boolean isEmpty() {
            return submodel.path("submodelElements").isEmpty();
        }
    }

    /** Says in the values where they come from: "MEASURED" or "SIMULATED". It is no element of the template. */
    public static final String BASIS = "#basis";

    /** The name of that word in the file. It opens the page that explains it. */
    static final String BASIS_NAME =
            "https://github.com/unknownyahia/aeris/blob/main/docs/battery-passport-fields.md#basis";

    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;
    private static final Set<String> HAS_TO_BE_THERE = Set.of("One", "OneToMany");

    private final JsonNode template;

    private OfficialForm(JsonNode template) {
        this.template = template;
    }

    /** @param part from 1 to 7, as in the title of the template */
    static OfficialForm part(int part) {
        String file = "/contracts/idta-02035/part-" + part + ".json";
        try (var in = OfficialForm.class.getResourceAsStream(file)) {
            return new OfficialForm(JsonMapper.shared().readTree(in).at("/submodels/0"));
        } catch (java.io.IOException problem) {
            throw new IllegalStateException(file + " is missing", problem);
        }
    }

    public String name() {
        return template.path("idShort").asString();
    }

    Filled fill(String id, Map<String, Object> values) {
        Count count = new Count();
        ObjectNode submodel = JSON.objectNode();
        submodel.put("modelType", "Submodel").put("kind", "Instance").put("id", id);
        for (String name :
                List.of("idShort", "administration", "semanticId", "supplementalSemanticIds"))
            if (template.has(name)) submodel.set(name, template.get(name).deepCopy());
        ArrayNode elements = JSON.arrayNode();
        for (JsonNode element : template.path("submodelElements")) {
            ObjectNode filled = fill(element, values.get(name(element)), "", count);
            if (filled != null) elements.add(filled);
        }
        submodel.set("submodelElements", elements);
        return new Filled(submodel, count.known, List.copyOf(count.missing));
    }

    private static final class Count {
        private int known;
        private final Set<String> missing = new LinkedHashSet<>();
    }

    /** The element with its value, or nothing. An element that has to be there and is not counts as missing. */
    private static ObjectNode fill(JsonNode element, Object value, String above, Count count) {
        String path = path(above, element);
        boolean list = value instanceof List<?>;
        if (value == null || list && ((List<?>) value).isEmpty()) {
            if (mustBeThere(element)) nothing(element, path, count);
            return null;
        }
        ObjectNode filled = (ObjectNode) element.deepCopy();
        for (String name :
                List.of(
                        "qualifiers",
                        "value",
                        "valueId",
                        "embeddedDataSpecifications",
                        "description",
                        "displayName")) filled.remove(name);
        switch (element.path("modelType").asString()) {
            case "SubmodelElementCollection" -> {
                ArrayNode inside = JSON.arrayNode();
                Map<?, ?> values = (Map<?, ?>) value;
                for (JsonNode child : element.path("value")) {
                    ObjectNode one = fill(child, values.get(name(child)), path, count);
                    if (one != null) inside.add(one);
                }
                if (inside.isEmpty()) return null;
                filled.set("value", inside);
                if (values.get(BASIS) instanceof String basis)
                    filled.putArray("extensions")
                            .addObject()
                            .put("name", BASIS_NAME)
                            .put("valueType", "xs:string")
                            .put("value", basis);
            }
            case "SubmodelElementList" -> {
                ArrayNode inside = JSON.arrayNode();
                JsonNode pattern = element.path("value").path(0);
                for (Object item : list ? (List<?>) value : List.of(value)) {
                    ObjectNode one = fill(pattern, item, path, count);
                    if (one == null) continue;
                    one.remove("idShort"); // the place in the list is its name (AASd-120)
                    inside.add(one);
                }
                if (inside.isEmpty()) return null;
                filled.set("value", inside);
            }
            case "MultiLanguageProperty" -> {
                filled.putArray("value")
                        .addObject()
                        .put("language", "en")
                        .put("text", value.toString());
                count(element, count);
            }
            case "File" -> {
                Map<?, ?> file = (Map<?, ?>) value;
                filled.put("contentType", (String) file.get("contentType"));
                filled.put("value", (String) file.get("value"));
                count(element, count);
            }
            default -> {
                filled.put("value", written(value, element.path("valueType").asString()));
                count(element, count);
            }
        }
        return filled;
    }

    private static void count(JsonNode element, Count count) {
        if (mustBeThere(element)) count.known++;
    }

    /** Whoever reads the page wants to know which values are missing, and not only that a whole chapter is. */
    private static void nothing(JsonNode element, String path, Count count) {
        boolean chapter = element.path("modelType").asString().equals("SubmodelElementCollection");
        List<JsonNode> needed =
                !chapter
                        ? List.of()
                        : element.path("value")
                                .valueStream()
                                .filter(OfficialForm::mustBeThere)
                                .toList();
        if (needed.isEmpty()) count.missing.add(path);
        else for (JsonNode child : needed) nothing(child, path(path, child), count);
    }

    private static boolean mustBeThere(JsonNode element) {
        return element.path("qualifiers")
                .valueStream()
                .filter(q -> q.path("type").asString().endsWith("Cardinality"))
                .anyMatch(q -> HAS_TO_BE_THERE.contains(q.path("value").asString()));
    }

    /** A line of a list has no name of its own. */
    private static String path(String above, JsonNode element) {
        String name = name(element);
        return name.isEmpty() ? above : above.isEmpty() ? name : above + "." + name;
    }

    private static String name(JsonNode element) {
        return element.path("idShort").asString("");
    }

    /** A value in the way in which its type is written (XML Schema). */
    private static String written(Object value, String type) {
        if (!(value instanceof Number number)) return value.toString();
        BigDecimal exact = new BigDecimal(number.toString());
        return switch (type) {
            case "xs:integer", "xs:unsignedInt" ->
                    exact.setScale(0, RoundingMode.HALF_UP).toPlainString();
            default -> exact.stripTrailingZeros().toPlainString();
        };
    }
}
