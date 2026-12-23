package aeris.passport.domain;

import static org.junit.jupiter.api.Assertions.*;

import aeris.assessment.api.Health;
import aeris.evidence.api.Basis;
import aeris.evidence.api.ModelDocument.Kind;
import aeris.parts.api.BatteryModel;
import aeris.parts.api.BatteryUnit.EuStatus;
import aeris.parts.api.PartType;
import aeris.parts.api.PublicFields;
import aeris.parts.api.RestrictedFields;
import aeris.passport.domain.BatteryFacts.Document;
import aeris.passport.domain.BatteryFacts.Reading;
import aeris.passport.domain.OfficialForm.Filled;
import com.networknt.schema.InputFormat;
import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.SpecificationVersion;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** Whoever reads the file knows only the official forms and not AERIS. */
class OfficialPassportTest {
    private static final String ADDRESS = "https://aeris.example/p/0123456789ABCDEFGHJKMNPQRS";
    private static final Instant DAY = Instant.parse("2026-10-05T09:30:00.123Z");

    private static final Schema OFFICIAL = schema();

    private static Schema schema() {
        try (var file =
                OfficialPassportTest.class.getResourceAsStream("/contracts/aas-3.0.8.json")) {
            return SchemaRegistry.withDefaultDialect(SpecificationVersion.DRAFT_2019_09)
                    .getSchema(
                            new String(file.readAllBytes(), StandardCharsets.UTF_8),
                            InputFormat.JSON);
        } catch (IOException problem) {
            throw new IllegalStateException(problem);
        }
    }

    private static List<?> mistakes(JsonNode file) {
        return OFFICIAL.validate(file.toString(), InputFormat.JSON);
    }

    /** The values of one form, by their names, the lines of lists together. */
    private static List<String> values(List<Filled> forms, String name) {
        List<String> found = new ArrayList<>();
        for (Filled form : forms) collect(form.submodel(), name, found);
        return found;
    }

    private static void collect(JsonNode node, String name, List<String> found) {
        if (node.path("idShort").asString("").equals(name) && !node.path("value").isContainer())
            found.add(node.path("value").asString());
        for (JsonNode child : node.path("submodelElements")) collect(child, name, found);
        if (node.path("value").isArray())
            for (JsonNode child : node.path("value")) collect(child, name, found);
    }

    @Test
    void theFilesFitTheOfficialSchema() {
        for (BatteryFacts battery : List.of(everything(), nothing()))
            assertEquals(
                    List.of(), mistakes(PassportFile.shell(ADDRESS, OfficialPassport.of(battery))));
        // And the schema really looks.
        var wrong = PassportFile.shell(ADDRESS, OfficialPassport.of(everything()));
        wrong.withArray("submodels").addObject().put("modelType", "Submodel");
        assertNotEquals(List.of(), mistakes(wrong));
    }

    /** With everything filled in, only those lines are empty that the document names, each with its reason. */
    @Test
    void theDocumentSaysWhatStaysEmpty() throws IOException {
        String text = Files.readString(Path.of("../docs/battery-passport-fields.md"));
        List<String> named =
                Pattern.compile("(?m)^\\| ([A-Za-z]+) \\| ([A-Za-z.]+) \\| .+ \\|$")
                        .matcher(text.substring(text.indexOf("### What the forms want")))
                        .results()
                        .map(r -> r.group(1) + ": " + r.group(2))
                        .filter(line -> !line.equals("Form: Line"))
                        .toList();
        List<String> empty =
                OfficialPassport.of(everything()).stream()
                        .flatMap(f -> f.missing().stream().map(line -> f.name() + ": " + line))
                        .toList();
        assertEquals(
                List.of(),
                empty.stream().filter(e -> named.stream().noneMatch(e::startsWith)).toList(),
                "say in the document why these are empty");
        assertEquals(
                List.of(),
                named.stream().filter(n -> empty.stream().noneMatch(e -> e.startsWith(n))).toList(),
                "these are filled in now");
    }

    @Test
    void whatNobodyKnowsIsNotInTheFile() {
        List<Filled> forms = OfficialPassport.of(nothing());
        assertEquals(1, forms.stream().mapToInt(Filled::known).sum(), "only the address");
        assertEquals(List.of(ADDRESS), values(forms, "URIOfTheProduct"));
        assertEquals(
                1, PassportFile.shell(ADDRESS, forms).path("submodels").size(), "no empty forms");
        assertTrue(
                forms.get(4).missing().stream().anyMatch(m -> m.startsWith("NumberOfFullCycles")));
    }

    @Test
    void theUnitsAreThoseOfTheForms() {
        List<Filled> forms = OfficialPassport.of(everything());
        assertEquals(
                List.of("0.0011"),
                values(forms, "InitialInternalResistanceOnBatteryCellLevel"),
                "ohms");
        assertEquals(
                List.of("0.018"),
                values(forms, "InitialInternalResistanceOnBatteryPackLevel"),
                "ohms");
        assertEquals(
                List.of("25"),
                values(forms, "InternalResistanceIncreaseOfBatteryPackLevel"),
                "18 became 22.5");
        assertEquals(List.of("10"), values(forms, "PowerFade"), "8000 became 7200");
        assertEquals(List.of("11.7"), values(forms, "CapacityFade"), "88.3 are left");
        assertEquals(List.of("1.861"), values(forms, "RemainingEnergyValue"), "kWh");
        assertEquals(List.of("0.9555", "2.94"), values(forms, "BatteryMaterialMass"), "of 14.7 kg");
        assertEquals(List.of("true", "false"), values(forms, "IsCriticalRawMaterial"));
        assertEquals(List.of("2025-03-01"), values(forms, "DateOfManufacture"));
        assertTrue(values(forms, "LastUpdate").stream().allMatch("2026-10-05T09:30:00Z"::equals));
        assertEquals(List.of("NMC"), values(forms, "ShortName"));
        assertEquals(List.of("industrial"), values(forms, "BatteryCategory"));
    }

    /** A reader of the file sees which numbers are made up, and nothing is calculated from them. */
    @Test
    void aSimulatedValueSaysSo() {
        String file = PassportFile.shell(ADDRESS, OfficialPassport.of(everything())).toString();
        assertEquals(1, file.split("\"SIMULATED\"", -1).length - 1, "the state of charge");
        JsonNode condition =
                PassportFile.linkedData(ADDRESS, OfficialPassport.of(everything()))
                        .path("ProductCondition");
        assertEquals("SIMULATED", condition.at("/StateOfCharge/basis").asString());
        assertEquals("MEASURED", condition.at("/NumberOfFullCycles/basis").asString());

        BatteryFacts b = everything();
        Map<String, Reading> made = new HashMap<>();
        b.newest()
                .forEach((name, r) ->
                        made.put(
                                name,
                                new Reading(
                                        r.value(), r.unit(), Basis.SIMULATED, r.at(), r.test())));
        Health h = b.health();
        Health practice =
                new Health(
                        h.status(),
                        h.retentionPercent(),
                        h.uncertaintyPercent(),
                        h.word(),
                        h.capacityAh(),
                        h.capacityUncertaintyAh(),
                        h.ratedCapacityAh(),
                        h.measuredAt(),
                        h.cycles(),
                        h.reasons(),
                        h.kind(),
                        true,
                        h.assessedAt(),
                        h.assessmentId());
        List<Filled> forms =
                OfficialPassport.of(
                        new BatteryFacts(
                                b.id(),
                                b.code(),
                                b.address(),
                                b.type(),
                                b.numbers(),
                                b.madeIn(),
                                b.madeAt(),
                                b.batch(),
                                b.firstUse(),
                                b.status(),
                                b.inspections(),
                                made,
                                b.first(),
                                practice,
                                b.healthTest(),
                                b.documents()));
        for (String calculated :
                List.of(
                        "CapacityFade",
                        "PowerFade",
                        "InternalResistanceIncreaseOfBatteryPackLevel"))
            assertEquals(List.of(), values(forms, calculated));
    }

    /** Every name in the linked data leads to its meaning, and no two names of one place to the same. */
    @Test
    void everyNameHasAMeaning() {
        var file = PassportFile.linkedData(ADDRESS, OfficialPassport.of(everything()));
        assertEquals(ADDRESS, file.path("@id").asString());
        assertTrue(meanings(file, file.path("@context")) > 150);
    }

    private static int meanings(JsonNode values, JsonNode words) {
        int found = 0;
        for (var one : values.properties()) {
            if (one.getKey().startsWith("@")) continue;
            JsonNode word = words.path(one.getKey());
            assertTrue(
                    word.path("@id").asString("").matches("(https?://|urn:)\\S+"),
                    one.getKey() + " has no meaning");
            found++;
            JsonNode value = one.getValue();
            for (JsonNode line : value.isArray() ? value : List.of(value))
                if (line.isObject()) found += meanings(line, word.path("@context"));
        }
        return found;
    }

    private static BigDecimal n(String number) {
        return new BigDecimal(number);
    }

    private static Reading reading(String value, String unit, Basis basis) {
        return new Reading(n(value), unit, basis, DAY, UUID.randomUUID());
    }

    /** A battery about which nobody has said anything. */
    static BatteryFacts nothing() {
        return new BatteryFacts(
                UUID.randomUUID(),
                "BAT-1",
                ADDRESS,
                new PartType(
                        UUID.randomUUID(),
                        "X",
                        "A battery",
                        "BATTERY",
                        "",
                        null,
                        1,
                        PartType.Whose.YOURS,
                        0,
                        null),
                List.of(),
                null,
                null,
                null,
                null,
                null,
                0,
                Map.of(),
                Map.of(),
                null,
                null,
                List.of());
    }

    /** A battery about which everything is known that AERIS has a place for. */
    static BatteryFacts everything() {
        PublicFields open =
                new PublicFields(
                        new PublicFields.Manufacturer(
                                "Halden",
                                "Battery Street 1",
                                "https://halden.example",
                                "info@halden.example"),
                        List.of(
                                new PublicFields.Substance(
                                        "Lithium hexafluorophosphate", "21324-40-3", n("1.2"))),
                        "Water",
                        List.of("Cobalt", "Lithium"),
                        List.of(
                                new PublicFields.Substance("Cobalt", "7440-48-4", n("6.5")),
                                new PublicFields.Substance("Aluminium", "7429-90-5", n("20"))),
                        new PublicFields.CarbonFootprint(
                                n("71.5"), "B", "https://halden.example/study"),
                        new PublicFields.RecycledContent(n("16"), n("6"), n("6"), null),
                        n("3"),
                        new PublicFields.Range(n("-10"), n("45")),
                        new PublicFields.Power(n("8000"), "10 s", "0 to 40"),
                        "IEC 62133",
                        n("70"),
                        new PublicFields.Storage(n("-20"), n("45"), "IEC 62133"),
                        "24 months",
                        new PublicFields.Efficiency(n("96"), n("93")),
                        new PublicFields.Resistance(n("1.1"), n("18")),
                        "1 C",
                        List.of(PublicFields.Marking.SEPARATE_COLLECTION),
                        "https://halden.example/waste");
        RestrictedFields inside =
                new RestrictedFields(
                        new RestrictedFields.Composition("NMC 811", "Graphite", "LiPF6"),
                        List.of(
                                new RestrictedFields.SparePart(
                                        "Connector", "AS150", "Halden", "parts@halden.example"),
                                new RestrictedFields.SparePart("Cell", "C-41", "Halden", null)),
                        new RestrictedFields.Dismantling(
                                "4 screws", "T8", 14, "14S1P", "Discharge first"),
                        "Do not pierce");
        BatteryModel model =
                new BatteryModel(
                        BatteryModel.Chemistry.LI_ION_NMC,
                        14,
                        n("51.8"),
                        n("42"),
                        n("58.8"),
                        n("41"),
                        n("2123.8"),
                        n("14.7"),
                        n("200"),
                        1000,
                        BatteryModel.BatteryClass.INDUSTRIAL,
                        open,
                        inside,
                        List.of(
                                new BatteryModel.SourcedValue(
                                        "massKg",
                                        "Data sheet",
                                        "14.7 kg",
                                        null,
                                        LocalDate.parse("2026-01-05"))),
                        null,
                        null);
        Map<String, Reading> newest = new HashMap<>();
        newest.put("ENERGY_THROUGHPUT", reading("512.4", "kWh", Basis.MEASURED));
        newest.put("CAPACITY_THROUGHPUT", reading("9870", "Ah", Basis.MEASURED));
        newest.put("CYCLE_COUNT", reading("241", "cycles", Basis.MEASURED));
        newest.put("DISCHARGE_CAPACITY", reading("36.2", "Ah", Basis.MEASURED));
        newest.put("DISCHARGE_ENERGY", reading("1861", "Wh", Basis.MEASURED));
        newest.put("STATE_OF_CHARGE", reading("63.4", "%", Basis.SIMULATED));
        newest.put("SELF_DISCHARGE", reading("2.1", "%", Basis.MEASURED));
        newest.put("ROUND_TRIP_EFFICIENCY", reading("94.4", "%", Basis.MEASURED));
        newest.put("PACK_RESISTANCE", reading("22.5", "mOhm", Basis.MEASURED));
        newest.put("POWER_CAPABILITY", reading("7200", "W", Basis.MEASURED));
        newest.put("TEMPERATURE_MAX", reading("38.4", "degC", Basis.MEASURED));
        List<Document> documents = new ArrayList<>();
        for (Kind kind : Kind.values())
            documents.add(
                    new Document(
                            UUID.randomUUID(),
                            kind.name().toLowerCase() + ".pdf",
                            "application/pdf",
                            kind));
        return new BatteryFacts(
                UUID.randomUUID(),
                "BAT-0007",
                ADDRESS,
                new PartType(
                        UUID.randomUUID(),
                        "HX-41",
                        "Halden HX-41",
                        "BATTERY",
                        "Halden",
                        "HX-41",
                        1,
                        PartType.Whose.YOURS,
                        3,
                        model),
                List.of("SN-4711"),
                LocalDate.parse("2025-03-01"),
                "Halden, Norway",
                "B-12",
                LocalDate.parse("2025-06-17"),
                EuStatus.ORIGINAL,
                2,
                newest,
                Map.of("DISCHARGE_CAPACITY", reading("41.3", "Ah", Basis.DECLARED)),
                new Health(
                        Health.Status.VALID,
                        n("88.3"),
                        n("1.1"),
                        Health.Word.GOOD,
                        n("36.2"),
                        n("0.4"),
                        n("41"),
                        DAY,
                        241,
                        List.of(),
                        Health.Kind.MEASURED_CAPACITY,
                        false,
                        DAY,
                        UUID.randomUUID()),
                UUID.randomUUID(),
                documents);
    }
}
