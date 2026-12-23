package aeris.evidence;

import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** Result files with many tests: what a preview says, what the confirmation adds, and the way back. */
class ImportApiTest extends ApiTest {
    private static final String HEAD =
            "battery,tested_at,capacity_ah,capacity_uncertainty_ah,energy_wh,current_a,cutoff_v,start_c,max_c,resistance_mohm,cycles,note\n";
    private static final Map<String, Object> PROTOCOL =
            Map.of("code", "CAP-TEST", "version", "0.1");

    private Person owner;
    private UUID organisation;
    private Workshop workshop;
    private UUID model;
    private UUID bench;
    private String first;
    private String second;

    @BeforeEach
    void anOrganisationWithTwoBatteriesAndATester() {
        owner = person("Olga");
        organisation = organisation(owner, "File loaders");
        workshop = new Workshop(admin);
        model = workshop.model();
        first = code(workshop.part(organisation, model));
        second = code(workshop.part(organisation, model));
        bench = as(owner).post("/sources", Workshop.tester()).expect(201).id();
        as(owner)
                .post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .expect(200);
    }

    private String code(UUID part) {
        return admin.sql("SELECT public_code FROM component_instance WHERE id = ?")
                .param(part)
                .query(String.class)
                .single();
    }

    private UUID id(String code) {
        return admin.sql("SELECT id FROM component_instance WHERE public_code = ?")
                .param(code)
                .query(UUID.class)
                .single();
    }

    /** A complete row, so many days ago at 09:35 in Qatar. */
    private static String row(String battery, int daysAgo, double capacity) {
        return "%s,%s 09:35,%s,0.4,1761,8.2,42,22.5,31,,,\n"
                .formatted(battery, day(daysAgo), capacity);
    }

    private static String day(int daysAgo) {
        return Instant.now().minus(daysAgo, ChronoUnit.DAYS).toString().substring(0, 10);
    }

    private String file(Person who, String text) {
        return as(who).upload("tests.csv", text.getBytes(StandardCharsets.UTF_8))
                .expect(201)
                .text("id");
    }

    private Map<String, Object> body(String file, Object... more) {
        Map<String, Object> body =
                new HashMap<>(
                        Map.of(
                                "fileId", file,
                                "sourceId", bench,
                                "protocol", PROTOCOL,
                                "timeZone", "Asia/Qatar"));
        for (int i = 0; i < more.length; i += 2)
            if (more[i + 1] == null) body.remove((String) more[i]);
            else body.put((String) more[i], more[i + 1]);
        return body;
    }

    private Answer start(Person who, String text, Object... more) {
        return as(who).post("/imports", body(file(who, text), more)).expect(201);
    }

    private Answer confirm(Person who, UUID load) {
        return as(who).post("/imports/" + load + "/confirmation", null).expect(200);
    }

    private Answer look(Person who, UUID load, String query) {
        return as(who).get("/imports/" + load + query).expect(200);
    }

    private static List<String> rows(Answer load, String... fields) {
        return StreamSupport.stream(load.at("rows").spliterator(), false)
                .map(row -> {
                    List<String> all = new ArrayList<>();
                    for (String field : fields) {
                        JsonNode value = row.at("/" + field.replace('.', '/'));
                        all.add(value.isNull() || value.isMissingNode() ? "-" : value.asString());
                    }
                    return String.join(" ", all);
                })
                .toList();
    }

    private static String counts(Answer load) {
        return "%s: %s = %s + %s + %s"
                .formatted(
                        load.text("status"),
                        load.text("read"),
                        load.text("added"),
                        load.text("known"),
                        load.text("refused"));
    }

    private int tests(String battery) {
        return as(owner).get("/parts/" + id(battery) + "/evidence").expect(200).at("items").size();
    }

    @Test
    void everyRowIsAccountedFor() {
        UUID by = id(second);
        as(owner)
                .post(
                        "/parts/" + by + "/evidence",
                        Workshop.capacityTest(bench, Instant.parse(day(3) + "T06:35:00Z"), 35.5))
                .expect(201);
        String text =
                HEAD
                        + row(first, 2, 34.2)
                        + row(second, 3, 35.5)
                        + "\n"
                        + row(first, 2, 34.2)
                        + row(first, 1, 34200)
                        + row("BAT-NOBODY", 2, 34.2)
                        + "%s,yesterday,34.2,0.4,1761,8.2,42,22.5,31,,,\n".formatted(first)
                        + "%s,%s 10:00,,,,,,,,21.4,118,Only the resistance\n"
                                .formatted(second, day(2));
        Answer load = start(owner, text);
        assertEquals("PREVIEW: 7 = 2 + 2 + 3", counts(load));
        assertEquals("2", load.text("batteries"));
        assertEquals(0, tests(first), "a preview stores nothing");

        Answer preview = look(owner, load.id(), "");
        assertEquals(
                List.of(
                        "2 ADD " + first + " -",
                        "3 KNOWN " + second + " -",
                        "5 KNOWN " + first + " -",
                        "6 REFUSED " + first + " OUT_OF_RANGE",
                        "7 REFUSED - NOT_FOUND",
                        "8 REFUSED - IMPORT_NOT_READABLE",
                        "9 ADD " + second + " -"),
                rows(preview, "row", "result", "part.code", "code"));
        assertEquals("83.4", preview.text("rows.0.retentionPercent"));
        assertEquals("The same as row 2.", preview.text("rows.2.detail"));
        assertTrue(
                preview.text("rows.3.detail").contains("Did you mean 34.2 Ah?"),
                preview.text("rows.3.detail"));
        assertEquals("BAT-NOBODY", preview.text("rows.4.text"));

        assertEquals("DONE: 7 = 2 + 2 + 3", counts(confirm(owner, load.id())));
        assertEquals(1, tests(first));
        assertEquals(2, tests(second));
        Answer part = as(owner).get("/parts/" + id(first)).expect(200);
        assertEquals("83.4", part.text("health.retentionPercent"), "calculated at once");
        assertEquals("GOOD", part.text("health.word"));
        assertTrue(part.at("findings").toString().contains("\"code\":\"FROM_FILE\""));
        assertFalse(part.at("findings").toString().contains("NO_FILE"));

        Answer after = look(owner, load.id(), "");
        assertEquals(
                rows(preview, "row", "result", "part.code", "code"),
                rows(after, "row", "result", "part.code", "code"),
                "the same rows, now as what happened");
        String test = after.text("rows.0.evidenceId");
        Answer one = as(owner).get("/evidence/" + test).expect(200);
        assertEquals("tests.csv 2", one.text("fromFile.fileName") + " " + one.text("fromFile.row"));
        assertEquals(load.id().toString(), one.text("fromFile.importId"));
        assertEquals("BENCH_TESTER", one.text("source.kind"));
        assertEquals("MEASURED", one.text("basis"));
        Answer resistance =
                as(owner).get("/evidence/" + after.text("rows.6.evidenceId")).expect(200);
        assertEquals("RESISTANCE_TEST", resistance.text("kind"));
        assertTrue(resistance.at("protocol").isNull(), "nobody discharged it");
        assertEquals("Only the resistance", resistance.text("note"));
    }

    @Test
    void theSameFileTwiceAddsNothing() {
        String text = HEAD + row(first, 2, 34.2) + row(second, 2, 33.1);
        confirm(owner, start(owner, text).id());
        Answer again = start(owner, text);
        assertEquals("PREVIEW: 2 = 0 + 2 + 0", counts(again));
        as(owner)
                .post("/imports/" + again.id() + "/confirmation", null)
                .refused(409, "ALREADY_EXISTS");
        assertEquals(1, tests(first));
    }

    @Test
    void aPreviewIsConfirmedOnce() {
        Answer load = start(owner, HEAD + row(first, 2, 34.2));
        String key = UUID.randomUUID().toString();
        String address = "/imports/" + load.id() + "/confirmation";
        Answer one = as(owner).with("Idempotency-Key", key).post(address, null).expect(200);
        Answer same = as(owner).with("Idempotency-Key", key).post(address, null).expect(200);
        assertEquals(one.body(), same.body(), "a lost answer comes once more");
        as(owner).post(address, null).refused(409, "ALREADY_EXISTS");
        assertEquals(1, tests(first));
    }

    /** Somebody read the display and typed it in, and then the file of the same tester comes. */
    @Test
    void aTestThatSomebodyTypedIsTheSameTest() {
        as(owner)
                .post(
                        "/parts/" + id(first) + "/evidence",
                        Workshop.capacityTest(bench, Instant.parse(day(2) + "T06:35:00Z"), 34.2))
                .expect(201);
        String seconds = row(first, 2, 34.2).replace("09:35", "09:35:41");
        assertEquals("PREVIEW: 1 = 0 + 1 + 0", counts(start(owner, HEAD + seconds)));

        Answer other = start(owner, HEAD + row(first, 2, 34.9));
        assertEquals("PREVIEW: 1 = 0 + 0 + 1", counts(other));
        Answer row = look(owner, other.id(), "");
        assertEquals("ALREADY_EXISTS", row.text("rows.0.code"));
        assertTrue(row.text("rows.0.detail").contains("has 34.2 Ah"), row.text("rows.0.detail"));
    }

    @Test
    void whatAPersonHasJudgedIsNotBroughtBackByAFile() {
        String text = HEAD + row(first, 2, 34.2) + row(second, 2, 33.1);
        Answer load = confirm(owner, start(owner, text).id());
        Answer rows = look(owner, load.id(), "");
        as(owner)
                .post(
                        "/evidence/" + rows.text("rows.0.evidenceId") + "/withdrawal",
                        Map.of("reason", "Wrong battery"))
                .expect(201);
        Map<String, Object> right =
                Workshop.capacityTest(bench, Instant.parse(day(2) + "T06:35:00Z"), 33.4);
        as(owner)
                .post(
                        "/evidence/" + rows.text("rows.1.evidenceId") + "/corrections",
                        Map.of("reason", "Typed wrong", "evidence", right))
                .expect(201);
        Answer again = look(owner, start(owner, text).id(), "");
        assertEquals("PREVIEW: 2 = 0 + 2 + 0", counts(again));
        assertEquals(
                List.of(
                        "Somebody took this test back: Wrong battery",
                        "Somebody has put this test right since."),
                rows(again, "detail"));
    }

    @Test
    void theSecondTestOfABatteryKnowsTheFirst() {
        Answer load =
                look(
                        owner,
                        start(owner, HEAD + row(first, 1, 38.4) + row(first, 5, 34.2)).id(),
                        "");
        assertEquals("[\"BETTER_THAN_BEFORE\"]", load.at("rows.0.warnings").toString());
        assertEquals("[]", load.at("rows.1.warnings").toString());
    }

    @Test
    void whatTheFormLacksIsSaidThereAndNotInEveryRow() {
        String text = HEAD + row(first, 2, 34.2) + row(second, 2, 33.1);
        String file = file(owner, text);
        refused(body(file, "protocol", null), "protocol", "PROTOCOL_REQUIRED");
        refused(
                body(file, "protocol", Map.of("code", "NONE", "version", "1")),
                "protocol",
                "PROTOCOL_REQUIRED");
        refused(body(file, "sourceId", UUID.randomUUID()), "sourceId", "SOURCE_REQUIRED");
        refused(
                body(file(owner, text.replace(",0.4,", ",,"))),
                "uncertaintyAh",
                "UNCERTAINTY_REQUIRED");
        assertEquals(
                "PREVIEW: 2 = 2 + 0 + 0",
                counts(start(owner, text.replace(",0.4,", ",,"), "uncertaintyAh", 0.3)));
        as(owner).patch("/sources/" + bench, Map.of("active", false)).expect(200);
        refused(body(file), "sourceId", "SOURCE_SWITCHED_OFF");
        // Even when not one row can be read.
        refused(
                body(file(owner, HEAD + ",,,,,,,,,,,nothing\n"), "sourceId", UUID.randomUUID()),
                "sourceId",
                "SOURCE_REQUIRED");
    }

    private void refused(Map<String, Object> body, String field, String code) {
        Answer answer = as(owner).post("/imports", body).refused(422, code);
        assertEquals(field, answer.text("problems.0.field"), answer.body().toString());
    }

    @Test
    void whatCanMeanTwoThingsIsAskedAllAtOnce() {
        String text =
                "battery;tested_at;capacity_ah;capacity_uncertainty_ah;current_a;start_c;energy_wh;cutoff_v;max_c\n%s;03/04/2026 09:35;34,250;0;8;22;1761;42;31\n"
                        .formatted(first);
        String file = file(owner, text);
        Answer questions =
                as(owner)
                        .post("/imports", body(file, "timeZone", null))
                        .refused(422, "IMPORT_NOT_READABLE");
        assertEquals(
                List.of("decimal", "dates", "timeZone"),
                StreamSupport.stream(questions.at("problems").spliterator(), false)
                        .map(e -> e.path("field").asString())
                        .toList());
        Answer load =
                as(owner)
                        .post(
                                "/imports",
                                body(
                                        file,
                                        "decimal",
                                        "COMMA",
                                        "dates",
                                        "DAY_FIRST",
                                        "uncertaintyAh",
                                        0.4))
                        .expect(201);
        Answer row = look(owner, load.id(), "");
        assertEquals("2026-04-03T06:35:00Z", row.text("rows.0.observedAt"));
        assertEquals("34.25", row.text("rows.0.values.0.value"));
        assertEquals(
                "COMMA DAY_FIRST", row.text("reading.decimal") + " " + row.text("reading.dates"));
    }

    @Test
    void anUnknownBatteryIsRegisteredFromTheFile() {
        workshop.part(organisation, model, "BAT-0815", Instant.parse("2025-01-01T00:00:00Z"));
        String text =
                HEAD
                        + row("KX-2291", 2, 34.2)
                        + row("KX-2291", 1, 34.1)
                        + row("KX-2292", 1, 35.1)
                        + row("BAT-O815", 1, 30.1);
        Answer load = start(owner, text);
        assertEquals("PREVIEW: 4 = 0 + 0 + 4", counts(load));
        assertEquals("KX-2291", load.text("unknown.0.number"), load.body().toString());
        assertEquals("2", load.text("unknown.0.rows"));
        assertEquals("[]", load.at("unknown.0.similar").toString());
        assertEquals("BAT-0815", load.text("unknown.2.similar.0.code"), "an O for a 0");

        String address = "/imports/" + load.id() + "/batteries";
        Answer now =
                as(owner)
                        .post(
                                address,
                                Map.of(
                                        "typeId",
                                        model,
                                        "scheme",
                                        "MAKER_SERIAL",
                                        "numbers",
                                        List.of("KX-2291", "KX-2292", "NOT-IN-THE-FILE")))
                        .expect(200);
        assertEquals("PREVIEW: 4 = 3 + 0 + 1", counts(now));
        Answer done = confirm(owner, load.id());
        assertEquals("DONE: 4 = 3 + 0 + 1", counts(done));
        Answer rows = look(owner, load.id(), "?result=ADD");
        UUID part = UUID.fromString(rows.text("rows.0.part.id"));
        Answer battery = as(owner).get("/parts/" + part).expect(200);
        assertEquals("KX-2291", battery.text("identifiers.0.value"));
        assertEquals(
                0,
                admin.sql("SELECT count(*) FROM part_identifier WHERE value = 'NOT-IN-THE-FILE'")
                        .query(Integer.class)
                        .single());
        as(owner)
                .post(
                        address,
                        Map.of(
                                "typeId",
                                model,
                                "scheme",
                                "OWN_CODE",
                                "numbers",
                                List.of("BAT-O815")))
                .refused(409, "ALREADY_EXISTS");
    }

    /** Whoever begins with AERIS has no tests yet, but a hundred batteries in a list, and perhaps not even a tester. */
    @Test
    void aListOfBatteriesNeedsNoTests() {
        String text =
                "Battery;Maker;Note\nKL-1;Halden;\nKL-2;Halden;Old one\n%s;;\n".formatted(first);
        String file = file(owner, text);
        Answer load = as(owner).post("/imports", Map.of("fileId", file)).expect(201);
        assertEquals("PREVIEW: 3 = 0 + 1 + 2", counts(load));
        assertTrue(load.at("onlyBatteries").asBoolean());
        assertTrue(load.at("source").isNull());
        assertEquals("[\"maker\"]", load.at("ignored").toString());
        assertEquals(
                List.of("REFUSED NOT_FOUND", "REFUSED NOT_FOUND", "KNOWN -"),
                rows(look(owner, load.id(), ""), "result", "code"));
        Answer now =
                as(owner)
                        .post(
                                "/imports/" + load.id() + "/batteries",
                                Map.of(
                                        "typeId",
                                        model,
                                        "scheme",
                                        "MAKER_SERIAL",
                                        "numbers",
                                        List.of("KL-1", "KL-2")))
                        .expect(200);
        assertEquals("PREVIEW: 3 = 0 + 3 + 0", counts(now));
        as(owner)
                .post("/imports/" + load.id() + "/confirmation", null)
                .refused(409, "ALREADY_EXISTS");
        // With tests in it, somebody has to say which device made them.
        as(owner)
                .post(
                        "/imports",
                        Map.of(
                                "fileId",
                                file(owner, HEAD + row(first, 1, 34)),
                                "timeZone",
                                "Asia/Qatar"))
                .refused(422, "SOURCE_REQUIRED");
    }

    @Test
    void ownCodesBecomeTheCodesOfTheBatteries() {
        String mark = UUID.randomUUID().toString().substring(0, 6).toUpperCase();
        Answer load = start(owner, HEAD + row("PACK " + mark, 2, 34.2));
        Map<String, Object> body =
                Map.of("typeId", model, "scheme", "OWN_CODE", "numbers", List.of("PACK " + mark));
        Answer refused = as(owner).post("/imports/" + load.id() + "/batteries", body).answer();
        if (refused.status() == 200)
            assertEquals(1, look(owner, load.id(), "?result=ADD").at("rows").size());
        else assertTrue(refused.text("detail").startsWith("PACK " + mark + ": "));
    }

    @Test
    void aWrongFileIsTakenBackAsAWhole() {
        String text = HEAD + row(first, 2, 34.2) + row(second, 2, 33.1) + row(second, 1, 33.0);
        Answer load = confirm(owner, start(owner, text).id());
        Answer rows = look(owner, load.id(), "");
        Map<String, Object> right =
                Workshop.capacityTest(bench, Instant.parse(day(2) + "T06:35:00Z"), 34.3);
        as(owner)
                .post(
                        "/evidence/" + rows.text("rows.0.evidenceId") + "/corrections",
                        Map.of("reason", "Typed wrong", "evidence", right))
                .expect(201);

        String address = "/imports/" + load.id() + "/withdrawal";
        Answer gone = as(owner).post(address, Map.of("reason", "Wrong time zone")).expect(200);
        assertEquals("TAKEN_BACK: 3 = 3 + 0 + 0", counts(gone));
        assertEquals("1", gone.text("takenBack.kept"), "the one that a person had put right");
        assertEquals("Wrong time zone", gone.text("takenBack.reason"));
        assertTrue(as(owner).get("/parts/" + id(second)).expect(200).at("health").isNull());
        Answer test = as(owner).get("/evidence/" + rows.text("rows.1.evidenceId")).expect(200);
        assertEquals("Import taken back: Wrong time zone", test.text("withdrawn.reason"));
        as(owner).post(address, Map.of("reason", "Again")).refused(409, "ALREADY_CORRECTED");

        // The right file may bring the same tests once more, and what a person has judged stays.
        Answer again = start(owner, text);
        assertEquals("PREVIEW: 3 = 2 + 1 + 0", counts(again));
        confirm(owner, again.id());
        assertEquals("ADD", look(owner, load.id(), "").text("rows.1.result"), "as it was then");
    }

    @Test
    void aWrongFileIsOneSlipAndNotAHundred() {
        StringBuilder text = new StringBuilder(HEAD);
        for (int day = 1; day <= 6; day++) text.append(row(first, day, 34.2));
        Answer load = confirm(owner, start(owner, text.toString()).id());
        as(owner)
                .post("/imports/" + load.id() + "/withdrawal", Map.of("reason", "Wrong file"))
                .expect(200);
        assertEquals(0, as(owner).get("/lessons").expect(200).at("items").size());
        Answer year = as(owner).get("/reports/numbers").expect(200);
        assertEquals("0", year.text("tests.takenBack"));
        assertEquals("0", year.text("tests.added"));
        assertEquals("1", year.text("tests.files"), "but it is said");
    }

    @Test
    void whoMayTakeAFileBack() {
        Person tech = member(as(owner), "Tom", "TECHNICIAN");
        Person other = member(as(owner), "Tina", "TECHNICIAN");
        Answer load = start(tech, HEAD + row(first, 2, 34.2));
        String address = "/imports/" + load.id() + "/withdrawal";
        Map<String, Object> why = Map.of("reason", "Wrong file");
        as(tech).post(address, why).refused(422, "CORRECTION_NOT_ALLOWED");
        confirm(tech, load.id());
        as(other).post(address, why).refused(403, "PERMISSION_MISSING");
        admin.sql("ALTER TABLE import_batch DISABLE TRIGGER USER").update();
        admin.sql("UPDATE import_batch SET finished_at = now() - interval '25 hours' WHERE id = ?")
                .param(load.id())
                .update();
        admin.sql("ALTER TABLE import_batch ENABLE TRIGGER USER").update();
        as(tech).post(address, why).refused(403, "PERMISSION_MISSING");
        as(owner).post(address, why).expect(200);
    }

    @Test
    void onlyWhoAddsTestsLoadsFiles() {
        Person auditor = member(as(owner), "Omar", "AUDITOR");
        String file = file(owner, HEAD + row(first, 2, 34.2));
        as(auditor).post("/imports", body(file)).refused(403, "PERMISSION_MISSING");
        Answer load = as(owner).post("/imports", body(file)).expect(201);
        as(auditor)
                .post("/imports/" + load.id() + "/confirmation", null)
                .refused(403, "PERMISSION_MISSING");
        assertEquals(1, as(auditor).get("/imports").expect(200).at("items").size());
        assertEquals(1, look(auditor, load.id(), "").at("rows").size());

        Person stranger = person("Sven");
        organisation(stranger, "Somebody else");
        as(stranger).get("/imports/" + load.id()).refused(404, "NOT_FOUND");
        as(stranger).post("/imports", body(file)).refused(404, "NOT_FOUND");
        as(stranger)
                .post("/imports/" + load.id() + "/confirmation", null)
                .refused(404, "NOT_FOUND");
        assertEquals(0, as(stranger).get("/imports").expect(200).at("items").size());
    }

    /** A file says something about many batteries, also about those that this person must not see. */
    @Test
    void whoIsLimitedToAFleetSeesOnlyTheOwnFiles() {
        Person tech = member(as(owner), "Tom", "TECHNICIAN");
        UUID fleet =
                as(owner)
                        .post("/fleets", Map.of("code", "NORTH", "name", "North"))
                        .expect(201)
                        .id();
        admin.sql(
                        "INSERT INTO membership_fleet (membership_id, fleet_id) SELECT m.id, ? FROM membership m JOIN person p ON p.id = m.person_id WHERE p.subject = ?")
                .params(fleet, tech.subject())
                .update();
        Answer all = start(owner, HEAD + row(first, 2, 34.2));
        as(tech).get("/imports/" + all.id()).refused(404, "NOT_FOUND");
        as(tech).get("/files/" + all.text("fileId")).refused(404, "NOT_FOUND");
        Answer own = start(tech, HEAD + row(first, 3, 34.2));
        assertEquals(1, as(tech).get("/imports").expect(200).at("items").size());
        assertEquals(2, as(owner).get("/imports").expect(200).at("items").size());
        assertEquals(1, look(tech, own.id(), "").at("rows").size());
        as(owner).get("/files/" + own.text("fileId")).expect(200);
    }

    @Test
    void aGuestLoadsTestsOnlyForWhatIsSharedWithThatRight() {
        Person guest = person("Gina");
        UUID workshopOf = organisation(guest, "Test house");
        UUID tester = as(guest).post("/sources", Workshop.tester()).expect(201).id();
        UUID may = id(first);
        UUID onlySees = id(second);
        workshop.share(may, organisation, workshopOf, true);
        workshop.share(onlySees, organisation, workshopOf, false);
        Answer load =
                start(guest, HEAD + row(first, 2, 34.2) + row(second, 2, 34.2), "sourceId", tester);
        assertEquals("PREVIEW: 2 = 1 + 0 + 1", counts(load));
        assertEquals("[]", load.at("unknown").toString(), "nobody registers it a second time");
        assertEquals(
                "PERMISSION_MISSING",
                look(guest, load.id(), "?result=REFUSED").text("rows.0.code"));
        confirm(guest, load.id());
        JsonNode test = as(owner).get("/parts/" + may + "/evidence").expect(200).at("items.0");
        assertEquals("Test house", test.at("/organisation/name").asString());
        assertTrue(test.path("fromFile").isNull(), "the file is the business of the test house");
        as(owner).get("/imports/" + load.id()).refused(404, "NOT_FOUND");
    }

    @Test
    void rowsComePageByPage() {
        StringBuilder text = new StringBuilder(HEAD);
        for (int day = 1; day <= 7; day++)
            text.append(row(day % 2 == 0 ? first : "NOBODY-" + day, day, 34.2));
        UUID load = start(owner, text.toString()).id();
        Answer page = look(owner, load, "?limit=2");
        assertEquals(List.of("2", "3"), rows(page, "row"));
        Answer next = look(owner, load, "?limit=2&cursor=" + page.text("next"));
        assertEquals(List.of("4", "5"), rows(next, "row"));
        Answer refused = look(owner, load, "?limit=3&result=REFUSED");
        assertEquals(List.of("2", "4", "6"), rows(refused, "row"));
        Answer last = look(owner, load, "?limit=3&result=REFUSED&cursor=" + refused.text("next"));
        assertEquals(List.of("8"), rows(last, "row"));
        assertTrue(last.at("next").isNull());
        Answer later = look(owner, load, "?limit=2&from=5");
        assertEquals(List.of("5", "6"), rows(later, "row"), "a link leads to one row of many");
        Answer onwards = look(owner, load, "?limit=2&from=5&cursor=" + later.text("next"));
        assertEquals(List.of("7", "8"), rows(onwards, "row"));
        as(owner).get("/imports/" + load + "?from=0").refused(400, "BAD_REQUEST");
        as(owner).get("/imports/" + load + "?cursor=nonsense").refused(400, "BAD_REQUEST");
    }

    @Test
    void whatIsNoTableIsRefusedWithAWayOut() {
        String pdf =
                as(owner)
                        .upload(
                                "report.pdf",
                                ("%PDF-1.7\n% " + UUID.randomUUID())
                                        .getBytes(StandardCharsets.UTF_8))
                        .expect(201)
                        .text("id");
        Answer answer = as(owner).post("/imports", body(pdf)).refused(422, "IMPORT_NOT_READABLE");
        assertTrue(answer.text("detail").contains("CSV UTF-8"), answer.text("detail"));
        as(owner)
                .post("/imports", body(file(owner, HEAD + row(first, 1, 34)), "adapter", "maccor"))
                .refused(422, "IMPORT_NOT_READABLE");
    }

    @Test
    void theTemplateIsATableForExcel() {
        var answer = as(owner).download("/imports/template");
        assertEquals(200, answer.statusCode());
        assertTrue(answer.headers().firstValue("Content-Type").orElse("").startsWith("text/csv"));
        assertTrue(new String(answer.body(), StandardCharsets.UTF_8).contains("EXAMPLE-1"));
    }
}
