package aeris.passport.domain;

import java.math.BigDecimal;
import java.util.List;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.ObjectNode;

/** The official forms in the two languages that other programs understand. */
public final class PassportFile {
    private static final JsonNodeFactory JSON = JsonNodeFactory.instance;

    private PassportFile() {}

    /**
     * An environment of the Asset Administration Shell, the language of the forms themselves.
     *
     * @param address what the code on the label opens: the name of the battery for everybody
     */
    public static ObjectNode shell(String address, List<OfficialForm.Filled> forms) {
        ObjectNode file = JSON.objectNode();
        ObjectNode shell = file.putArray("assetAdministrationShells").addObject();
        shell.put("modelType", "AssetAdministrationShell")
                .put("idShort", "Battery")
                .put("id", address + "#shell");
        shell.putObject("assetInformation")
                .put("assetKind", "Instance")
                .put("globalAssetId", address);
        ArrayNode references = shell.putArray("submodels");
        ArrayNode submodels = file.putArray("submodels");
        for (OfficialForm.Filled form : forms) {
            if (form.isEmpty()) continue;
            submodels.add(form.submodel());
            references
                    .addObject()
                    .put("type", "ModelReference")
                    .putArray("keys")
                    .addObject()
                    .put("type", "Submodel")
                    .put("value", form.submodel().path("id").asString());
        }
        return file;
    }

    /**
     * Linked data (JSON-LD 1.1): short names for people, and above them for each name the address of its meaning. A program
     * that has never heard of AERIS can look up there what a value is.
     */
    public static ObjectNode linkedData(String address, List<OfficialForm.Filled> forms) {
        ObjectNode file = JSON.objectNode();
        ObjectNode words = file.putObject("@context");
        words.put("@version", new BigDecimal("1.1"))
                .put("xsd", "http://www.w3.org/2001/XMLSchema#");
        file.put("@id", address);
        for (OfficialForm.Filled form : forms)
            if (!form.isEmpty()) {
                ObjectNode word = words.putObject(form.name()).put("@id", meaning(form.submodel()));
                file.set(form.name(), names(form.submodel().path("submodelElements"), word));
            }
        return file;
    }

    /** The elements as names and values. What the names mean goes into the word above them. */
    private static ObjectNode names(JsonNode elements, ObjectNode above) {
        ObjectNode words = above.withObject("/@context");
        ObjectNode all = JSON.objectNode();
        for (JsonNode element : elements) {
            String name = element.path("idShort").asString();
            ObjectNode word = words.withObject("/" + name).put("@id", meaning(element));
            all.set(name, value(element, word));
        }
        return all;
    }

    private static JsonNode value(JsonNode element, ObjectNode word) {
        JsonNode value = element.path("value");
        switch (element.path("modelType").asString()) {
            case "SubmodelElementCollection" -> {
                ObjectNode all = names(value, word);
                for (JsonNode more : element.path("extensions")) {
                    word.withObject("/@context")
                            .putObject("basis")
                            .put("@id", more.path("name").asString());
                    all.set("basis", more.path("value"));
                }
                return all;
            }
            case "SubmodelElementList" -> {
                ArrayNode all = JSON.arrayNode();
                for (JsonNode one : value) all.add(value(one, word));
                return all;
            }
            case "MultiLanguageProperty" -> {
                word.put("@language", value.at("/0/language").asString());
                return value.at("/0/text");
            }
            case "File" -> {
                word.put("@type", "@id");
                return value;
            }
            default -> {
                String type = element.path("valueType").asString();
                switch (type) {
                    case "xs:string" -> {}
                    case "xs:anyURI" -> word.put("@type", "@id");
                    default -> word.put("@type", type.replace("xs:", "xsd:"));
                }
                return value;
            }
        }
    }

    /** The first name of its meaning that is an address of the web. Every element of the forms has one. */
    private static String meaning(JsonNode element) {
        ArrayNode all = JSON.arrayNode();
        all.add(element.path("semanticId"))
                .addAll(element.path("supplementalSemanticIds").values());
        return all.valueStream()
                .map(id -> id.at("/keys/0/value").asString(""))
                .filter(id -> id.startsWith("http") || id.startsWith("urn:"))
                .findFirst()
                .orElseThrow(() ->
                        new IllegalStateException(element.path("idShort") + " has no meaning"));
    }
}
