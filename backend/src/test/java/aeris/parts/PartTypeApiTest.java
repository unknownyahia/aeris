package aeris.parts;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** Battery models: every value with its source, what was there before, and who may change what. */
class PartTypeApiTest extends ApiTest {
    private Workshop workshop;
    private Person owner;
    private UUID organisation;

    @BeforeEach
    void open() {
        workshop = new Workshop(admin);
        owner = person("Olivia Owner");
        organisation = organisation(owner, "Models");
    }

    private static Map<String, Object> source(String field, String words) {
        return Map.of(
                "field",
                field,
                "document",
                "Data sheet, page 2",
                "statedAs",
                words,
                "url",
                "https://halden.example/hx-41.pdf",
                "readOn",
                "2026-01-05");
    }

    /** 41 Ah at 51.8 V, 14.7 kg, each with its source. */
    private static Map<String, Object> facts(Object ratedCapacityAh) {
        Map<String, Object> facts = new LinkedHashMap<>();
        facts.put("nominalVoltageV", 51.8);
        facts.put("ratedCapacityAh", ratedCapacityAh);
        facts.put("massKg", 14.7);
        facts.put("euBatteryClass", "UNKNOWN");
        facts.put(
                "sources",
                List.of(
                        source("nominalVoltageV", "51.8 V (14S)"),
                        source("ratedCapacityAh", "41 Ah at 0.2C"),
                        source("massKg", "14.7 ± 0.3 kg")));
        return facts;
    }

    private static Map<String, Object> battery(String code, Map<String, Object> facts) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", code);
        body.put("name", "Halden " + code);
        body.put("category", "BATTERY");
        body.put("maker", "Halden");
        body.put("makerPartNumber", code + "-14S");
        if (facts != null) body.put("battery", facts);
        return body;
    }

    private static List<String> texts(JsonNode list, String field) {
        return StreamSupport.stream(list.spliterator(), false)
                .map(n -> field == null ? n.asString() : n.path(field).asString())
                .toList();
    }

    @Test
    void aModelIsShownWithTheWordsOfTheMakerForEveryValue() {
        Answer added = as(owner).post("/part-types", battery("HX-41", facts(41))).expect(201);
        assertEquals("\"1\"", added.version());
        Answer model = as(owner).get("/part-types/" + added.id()).expect(200);
        assertEquals("YOURS", model.text("whose"));
        assertEquals("HX-41-14S", model.text("makerPartNumber"));
        assertEquals(new BigDecimal("41"), model.at("battery.ratedCapacityAh").decimalValue());
        assertTrue(model.at("battery.ratedEnergyWh").isMissingNode(), "nobody guesses the energy");
        assertTrue(model.at("battery.chemistry").isMissingNode());
        assertEquals("41 Ah at 0.2C", model.text("battery.sources.2.statedAs"));
        assertEquals("https://halden.example/hx-41.pdf", model.text("battery.sources.2.url"));
        assertEquals(0, model.at("battery.changes").size());
        assertEquals(26, model.at("battery.euFields.0.total").intValue());
        assertTrue(texts(model.at("battery.euFields.0.missing"), null).contains("carbonFootprint"));

        Answer list = as(owner).get("/part-types?category=BATTERY&limit=200").expect(200);
        List<String> all = texts(list.at("items"), "id");
        assertTrue(all.contains(added.text("id")));
        assertTrue(texts(list.at("items"), "code").contains("DB2160"), "the shared list");
    }

    /** Whoever had to paste an address for a type plate could only invent one. */
    @Test
    void aTypePlateIsASourceWithoutAWebAddress() {
        Map<String, Object> facts = facts(41);
        Map<String, Object> plate = new LinkedHashMap<>(source("massKg", "14.7 kg"));
        plate.put("document", "Type plate");
        plate.remove("url");
        facts.put(
                "sources",
                List.of(
                        source("nominalVoltageV", "51.8 V"),
                        source("ratedCapacityAh", "41 Ah"),
                        plate));
        Answer added = as(owner).post("/part-types", battery("HX-40", facts)).expect(201);
        assertEquals("Type plate", added.text("battery.sources.0.document"));
        assertTrue(added.at("battery.sources.0.url").isMissingNode());
        assertEquals("https://halden.example/hx-41.pdf", added.text("battery.sources.1.url"));
        plate.put("url", "");
        as(owner).post("/part-types", battery("HX-39", facts)).refused(400, "BAD_REQUEST");
    }

    @Test
    void aValueWithoutItsSourceIsRefusedByName() {
        Map<String, Object> facts = facts(41);
        facts.put("expectedCycles", 1000);
        facts.put("publicFields", Map.of("warranty", "12 months"));
        Answer answer =
                as(owner)
                        .post("/part-types", battery("HX-42", facts))
                        .refused(422, "SOURCE_REQUIRED");
        assertEquals("battery.expectedCycles", answer.text("field"));
        assertEquals(
                List.of("battery.expectedCycles", "battery.publicFields.warranty"),
                texts(answer.at("problems"), "field"));
    }

    @Test
    void milliampereHoursAreRefusedWithAHelpfulMessage() {
        Answer answer =
                as(owner)
                        .post("/part-types", battery("HX-43", facts(41000)))
                        .refused(422, "UNIT_MISMATCH");
        assertEquals("battery.ratedCapacityAh", answer.text("field"));
        assertEquals(
                "41,000 looks like milliampere-hours (mAh). In ampere-hours it is 41.",
                answer.text("detail"));
        assertFalse(
                texts(as(owner).get("/part-types?limit=200").expect(200).at("items"), "code")
                        .contains("HX-43"),
                "nothing was saved");
    }

    @Test
    void wrongInputsNameTheirField() {
        Map<String, Object> script = facts(41);
        script.put(
                "sources",
                List.of(
                        source("nominalVoltageV", "51.8 V"),
                        source("massKg", "14.7 kg"),
                        Map.of(
                                "field", "ratedCapacityAh",
                                "document", "Data sheet",
                                "statedAs", "41 Ah",
                                "url", "javascript:alert(1)",
                                "readOn", "2026-01-05")));
        assertEquals(
                "battery.sources[2].url",
                as(owner)
                        .post("/part-types", battery("HX-44", script))
                        .refused(400, "BAD_REQUEST")
                        .text("field"));
        Map<String, Object> made = facts(41);
        made.put("euFields", List.of());
        as(owner).post("/part-types", battery("HX-44", made)).refused(400, "BAD_REQUEST");
        Map<String, Object> unknown = facts(41);
        unknown.put("colour", "red");
        assertEquals(
                "battery.colour",
                as(owner)
                        .post("/part-types", battery("HX-44", unknown))
                        .refused(400, "BAD_REQUEST")
                        .text("field"));
        Map<String, Object> motor = battery("HM-1", facts(41));
        motor.put("category", "MOTOR");
        as(owner).post("/part-types", motor).refused(422, "WRONG_PART_CATEGORY");
    }

    @Test
    void theSameModelTwiceIsNoticedInOneOrganisationOnly() {
        UUID id = as(owner).post("/part-types", battery("HX-45", facts(41))).expect(201).id();
        assertEquals(
                "code",
                as(owner)
                        .post("/part-types", battery("hx-45", facts(41)))
                        .refused(409, "ALREADY_EXISTS")
                        .text("field"));
        Person other = person("Other Owner");
        organisation(other, "Neighbours");
        as(other).post("/part-types", battery("HX-45", facts(41))).expect(201);
        // And the same request twice makes one model.
        String key = UUID.randomUUID().toString();
        Caller again = as(owner).with("Idempotency-Key", key);
        UUID first = again.post("/part-types", battery("HX-46", facts(41))).expect(201).id();
        assertEquals(
                first, again.post("/part-types", battery("HX-46", facts(41))).expect(201).id());
        assertNotEquals(id, first);
    }

    @Test
    void aChangeKeepsWhatWasThereBefore() {
        Answer added = as(owner).post("/part-types", battery("HX-47", facts(40))).expect(201);
        String path = "/part-types/" + added.id();
        Map<String, Object> better = facts(41);
        better.put("massKg", 14.9);
        Map<String, Object> body = battery("HX-47", better);
        body.put("name", "Halden HX-47 new");
        assertEquals("VERSION_REQUIRED", as(owner).put(path, body).expect(428).text("code"));
        Answer changed = as(owner).seen(added.version()).put(path, body).expect(200);
        assertEquals("\"2\"", changed.version());
        assertEquals("Olivia Owner", changed.text("battery.changes.0.person.name"));
        assertEquals(
                List.of("name", "ratedCapacityAh", "massKg"),
                texts(changed.at("battery.changes.0.fields"), "field"));
        assertEquals(
                List.of("Halden HX-47", "40", "14.7"),
                texts(changed.at("battery.changes.0.fields"), "was"));
        // Somebody who still has the old page open does not overwrite it.
        assertEquals(
                2,
                as(owner)
                        .seen(added.version())
                        .put(path, body)
                        .refused(412, "VERSION_CHANGED")
                        .at("currentVersion")
                        .intValue());
        as(owner).seen("7").put(path, body).refused(400, "BAD_REQUEST");
        as(owner).seen("\"2\"").put(path, battery("HX-47", null)).refused(422, "VALUE_MISSING");
        Map<String, Object> motor = battery("HX-47", null);
        motor.put("category", "MOTOR");
        as(owner).seen("\"2\"").put(path, motor).refused(400, "BAD_REQUEST");
    }

    /** A bench with a checked protocol, so its tests give a result. */
    private UUID bench(Person person) {
        as(person)
                .post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of(
                                "reviewedBy",
                                "Dr. Test",
                                "reviewedOn",
                                LocalDate.now().minusDays(1).toString()))
                .expect(200);
        return as(person).post("/sources", tester()).expect(201).id();
    }

    @Test
    void anOldResultStillShowsTheCapacityItWasCalculatedWith() {
        Answer added = as(owner).post("/part-types", battery("HX-48", facts(40.5))).expect(201);
        UUID battery = workshop.part(organisation, added.id());
        UUID bench = bench(owner);
        Instant at = Instant.now().minusSeconds(3600);
        Answer tested =
                as(owner)
                        .post("/parts/" + battery + "/evidence", capacityTest(bench, at, 34))
                        .expect(201);
        assertEquals("[]", tested.at("health.reasons").toString());
        assertEquals(new BigDecimal("84.0"), tested.at("health.retentionPercent").decimalValue());
        as(owner)
                .seen(added.version())
                .put("/part-types/" + added.id(), battery("HX-48", facts(41)))
                .expect(200);

        Answer results = as(owner).get("/parts/" + battery + "/assessments").expect(200);
        assertEquals(2, results.at("items").size());
        JsonNode now = results.at("items.0");
        JsonNode before = results.at("items.1");
        assertEquals(new BigDecimal("82.9"), now.at("/health/retentionPercent").decimalValue());
        assertEquals(41, now.at("/health/ratedCapacityAh").intValue());
        assertEquals(new BigDecimal("84.0"), before.at("/health/retentionPercent").decimalValue());
        assertEquals(
                new BigDecimal("40.5"),
                before.at("/health/ratedCapacityAh").decimalValue(),
                "says what it used");
        assertEquals(now.path("id"), before.path("replacedBy"));
        assertEquals(
                new BigDecimal("82.9"),
                as(owner)
                        .get("/parts/" + battery)
                        .expect(200)
                        .at("health.retentionPercent")
                        .decimalValue());
        // A new weight does not touch any result.
        Map<String, Object> heavier = facts(41);
        heavier.put("massKg", 15);
        as(owner)
                .seen("\"2\"")
                .put("/part-types/" + added.id(), battery("HX-48", heavier))
                .expect(200);
        assertEquals(
                2,
                as(owner).get("/parts/" + battery + "/assessments").expect(200).at("items").size());
    }

    @Test
    void testsOfARepairShopAreCalculatedAgainToo() {
        Answer added = as(owner).post("/part-types", battery("HX-49", facts(40.5))).expect(201);
        UUID battery = workshop.part(organisation, added.id());
        Person hana = person("Hana Shop");
        UUID shop = organisation(hana, "Repair shop");
        workshop.share(battery, organisation, shop, true);
        UUID bench = bench(hana);
        as(hana).post(
                        "/parts/" + battery + "/evidence",
                        capacityTest(bench, Instant.now().minusSeconds(3600), 34))
                .expect(201);
        // The guest reads the model of the part and cannot change it.
        Answer seen = as(hana).get("/part-types/" + added.id()).expect(200);
        assertEquals("OTHER", seen.text("whose"));
        as(hana).seen(added.version())
                .put("/part-types/" + added.id(), battery("HX-49", facts(30)))
                .refused(403, "PERMISSION_MISSING");
        as(owner)
                .seen(added.version())
                .put("/part-types/" + added.id(), battery("HX-49", facts(41)))
                .expect(200);
        // The owner never had the protocol checked. The shop had, and that still counts.
        Answer part = as(owner).get("/parts/" + battery).expect(200);
        assertEquals("VALID", part.text("health.status"));
        assertEquals(new BigDecimal("82.9"), part.at("health.retentionPercent").decimalValue());
    }

    @Test
    void onlyPeopleWhoMaySetUpEnterModels() {
        Person tom = member(as(owner), "Tom Technician", "TECHNICIAN");
        Person ada = member(as(owner), "Ada Assessor", "ASSESSOR");
        as(tom).post("/part-types", battery("HX-50", facts(41))).refused(403, "PERMISSION_MISSING");
        UUID id = as(ada).post("/part-types", battery("HX-50", facts(41))).expect(201).id();
        as(tom).get("/part-types/" + id).expect(200);
        as(tom).seen("\"1\"")
                .put("/part-types/" + id, battery("HX-50", facts(41)))
                .refused(403, "PERMISSION_MISSING");
        Person stranger = person("Stranger");
        organisation(stranger, "Strangers");
        as(stranger).get("/part-types/" + id).refused(404, "NOT_FOUND");
        as(stranger)
                .seen("\"1\"")
                .put("/part-types/" + id, battery("HX-50", facts(41)))
                .refused(404, "NOT_FOUND");
    }

    @Test
    void theSharedListComesWithRealSourcesAndNobodyChangesIt() {
        Answer list = as(owner).get("/part-types?category=BATTERY&limit=200").expect(200);
        JsonNode dji =
                StreamSupport.stream(list.at("items").spliterator(), false)
                        .filter(t -> t.path("code").asString().equals("DB2160"))
                        .findFirst()
                        .orElseThrow();
        assertEquals("SHARED", dji.path("whose").asString());
        assertEquals("UNKNOWN", dji.at("/battery/euBatteryClass").asString());
        assertTrue(dji.at("/battery/ratedEnergyWh").isMissingNode(), "DJI does not state it");
        for (JsonNode source : dji.at("/battery/sources"))
            assertTrue(source.path("url").asString().startsWith("https://www.dji.com/"));
        as(owner)
                .seen("\"" + dji.path("version") + "\"")
                .put("/part-types/" + dji.path("id").asString(), battery("DB2160", facts(41)))
                .refused(403, "PERMISSION_MISSING");
    }

    @Test
    void howToOpenItIsOnlyForPeopleWhoHaveSuchABattery() {
        UUID model = workshop.model();
        admin.sql(
                        """
                        WITH m AS (UPDATE battery_model SET public_fields = '{"warranty": "12 months"}', restricted_fields = '{"safetyMeasures": "Wear gloves"}', saved_at = now()
                                    WHERE component_type_id = ? RETURNING component_type_id)
                        INSERT INTO battery_model_source (component_type_id, field, document, stated_as, source_url, retrieved_on)
                        SELECT component_type_id, f, 'Manual', 'as written', 'https://halden.example/', '2026-01-05' FROM m, unnest(ARRAY['publicFields.warranty', 'restrictedFields.safetyMeasures']) f
                        """)
                .param(model)
                .update();
        Answer stranger = as(owner).get("/part-types/" + model).expect(200);
        assertEquals("12 months", stranger.text("battery.publicFields.warranty"));
        assertFalse(stranger.raw().body().contains("Wear gloves"));
        assertFalse(stranger.raw().body().contains("restrictedFields.safetyMeasures\",\"doc"));
        assertEquals(1, stranger.at("battery.euFields.1.filled").intValue());
        workshop.part(organisation, model);
        assertEquals(
                "Wear gloves",
                as(owner)
                        .get("/part-types/" + model)
                        .expect(200)
                        .text("battery.restrictedFields.safetyMeasures"));
    }
}
