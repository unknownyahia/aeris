package aeris.parts;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** Which battery is this? The four cases of a number, and everything that goes wrong with one. */
class PartIdentityApiTest extends ApiTest {
    private static final Instant NOW = Instant.now().truncatedTo(ChronoUnit.SECONDS);
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID type;

    /** Other tests use the same numbers. A maker of its own keeps them apart. */
    private final String maker = "Halden " + UUID.randomUUID();

    @BeforeEach
    void open() {
        workshop = new Workshop(admin);
        owner = person("Olivia Owner");
        organisation = organisation(owner, "Numbers");
        type = as(owner).post("/part-types", model("HX-41", "BATTERY")).expect(201).id();
    }

    private Map<String, Object> model(String code, String category) {
        return Map.of("code", code, "name", "Halden " + code, "category", category, "maker", maker);
    }

    private static Instant daysAgo(int days) {
        return NOW.minus(days, ChronoUnit.DAYS);
    }

    private static Map<String, Object> number(String scheme, String value) {
        return Map.of("scheme", scheme, "value", value);
    }

    private static Map<String, Object> serial(String value) {
        return number("MAKER_SERIAL", value);
    }

    private static Map<String, Object> twice(String value, String note) {
        Map<String, Object> number = new HashMap<>(serial(value));
        number.put("disputed", true);
        if (note != null) number.put("note", note);
        return number;
    }

    private Map<String, Object> battery(Map<?, ?>... numbers) {
        return Map.of("typeId", type, "identifiers", List.of(numbers));
    }

    private Answer registered(String serial) {
        return as(owner).post("/parts", battery(serial(serial))).expect(201);
    }

    private Answer part(UUID id) {
        return as(owner).get("/parts/" + id).expect(200);
    }

    private static List<String> all(JsonNode list, String field) {
        return list.valueStream().map(i -> i.path(field).asString()).toList();
    }

    private List<String> found(String search) {
        return all(as(owner).get("/parts?search=" + search).expect(200).at("items"), "code");
    }

    private int openWork(UUID part) {
        return as(owner)
                .get("/parts")
                .expect(200)
                .at("items")
                .valueStream()
                .filter(i -> i.path("id").asString().equals(part.toString()))
                .findFirst()
                .orElseThrow()
                .path("openWork")
                .intValue();
    }

    private String lastSentence(UUID part) {
        return as(owner).get("/parts/" + part + "/history").expect(200).text("items.0.text");
    }

    // 1. The number can be read, and nobody has it yet.

    @Test
    void aBatteryWithANewNumberGetsACodeAndALabelAtOnce() {
        Answer one = registered("HT-88214");
        assertEquals("BAT-0001", one.text("code"), "the first free code");
        assertEquals("BAT-0002", registered("HT-88215").text("code"));
        assertEquals("HT-88214", one.text("identifiers.0.value"));
        assertEquals("ACTIVE", one.text("identifiers.0.status"));
        assertTrue(one.at("identifiers.0.alsoOn").isMissingNode());
        assertTrue(one.text("labels.0.token").matches("[0-9A-HJKMNP-TV-Z]{26}"));
        assertEquals("IN_STOCK", one.text("where.state"));
        assertEquals("\"1\"", one.version());
        assertEquals(List.of("BAT-0001"), found("ht88214"));
        assertEquals("Registered with the number HT-88214", lastSentence(one.id()));
        assertTrue(
                as(owner)
                        .get("/parts/" + one.id() + "/integrity")
                        .expect(200)
                        .at("intact")
                        .asBoolean());
    }

    @Test
    void theSameRequestTwiceRegistersOneBattery() {
        String key = UUID.randomUUID().toString();
        Answer first =
                as(owner)
                        .with("Idempotency-Key", key)
                        .post("/parts", battery(serial("HT-1")))
                        .expect(201);
        Answer again =
                as(owner)
                        .with("Idempotency-Key", key)
                        .post("/parts", battery(serial("HT-1")))
                        .expect(201);
        assertEquals(first.body(), again.body());
        assertEquals(1, as(owner).get("/parts").expect(200).at("items").size());
    }

    @Test
    void theFactsOfABatteryAreCheckedAllAtOnce() {
        Map<String, Object> body = new HashMap<>(battery(serial("HT-2")));
        body.put("code", "pack-7");
        body.put(
                "battery",
                Map.of(
                        "manufacturedMonth",
                        "2025-03",
                        "manufacturedPlace",
                        "Halden",
                        "batchCode",
                        "B-7",
                        "firstUsedOn",
                        "2025-06-10"));
        Answer part = as(owner).post("/parts", body).expect(201);
        assertEquals("PACK-7", part.text("code"));
        assertEquals("2025-03", part.text("battery.manufacturedMonth"));
        assertEquals("ORIGINAL", part.text("battery.euStatus"));

        body.put("identifiers", List.of(serial("---")));
        body.put("battery", Map.of("manufacturedMonth", "2099-01", "firstUsedOn", "1980-01-01"));
        Answer wrong = as(owner).post("/parts", body).refused(400, "BAD_REQUEST");
        assertEquals(
                List.of(
                        "identifiers.0.value",
                        "battery.manufacturedMonth",
                        "battery.firstUsedOn",
                        "code"),
                all(wrong.at("problems"), "field"));
    }

    // 2. The number can be read, and another battery has it already.

    @Test
    void aNumberThatIsUsedAlreadyShowsTheOtherBatteryAndIsNeverSavedByAccident() {
        UUID first = registered("HT-88214").id();
        for (String written : List.of("HT-88214", "ht 88 214", "HT88214", "ht–88214", "HT-٨٨٢١٤")) {
            Answer no =
                    as(owner)
                            .post("/parts", battery(serial(written)))
                            .refused(409, "NUMBER_ALREADY_USED");
            assertEquals("identifiers.0.value", no.text("field"));
            assertTrue(no.text("detail").contains("BAT-0001"), no.text("detail"));
            Answer check = numbers(written);
            assertEquals(List.of(first.toString()), partsOf(check, "same"), written);
            assertEquals("HT-88214", check.text("same.0.value"));
            assertFalse(check.at("elsewhere").asBoolean());
        }
        assertEquals(1, as(owner).get("/parts").expect(200).at("items").size());

        as(owner).post("/parts", battery(twice("HT-88214", null))).refused(422, "VALUE_MISSING");
        Answer second =
                as(owner)
                        .post("/parts", battery(twice("HT-88214", "Both plates say so")))
                        .expect(201);
        assertEquals("DISPUTED", second.text("identifiers.0.status"));
        assertEquals("Both plates say so", second.text("identifiers.0.note"));
        assertEquals("BAT-0001", second.text("identifiers.0.alsoOn.0.code"));
        assertEquals("BAT-0002", part(first).text("identifiers.0.alsoOn.0.code"));
        assertEquals(List.of("BAT-0001", "BAT-0002"), found("HT-88214"), "the search shows both");
        assertEquals(List.of(1, 1), List.of(openWork(first), openWork(second.id())));
        assertEquals(
                "Registered with the number HT-88214, which another part carries too. Both plates say so",
                lastSentence(second.id()));

        // Somebody looks again: the first plate says something else.
        String number = part(first).text("identifiers.0.id");
        as(owner)
                .patch(
                        "/parts/" + second.id() + "/identifiers/" + second.text("identifiers.0.id"),
                        Map.of("status", "ACTIVE", "note", "The plate is clear"))
                .refused(409, "NUMBER_ALREADY_USED");
        Answer wrong =
                as(owner)
                        .patch(
                                "/parts/" + first + "/identifiers/" + number,
                                Map.of("status", "WRONG", "note", "It says HT-88274"))
                        .expect(200);
        assertEquals("WRONG", wrong.text("status"));
        assertFalse(wrong.at("endedAt").isNull());
        as(owner).post("/parts/" + first + "/identifiers", serial("HT-88275")).expect(201);
        // One step for the most common mistake: this is the right number, and the old one was typed
        // wrong.
        Map<String, Object> right = new HashMap<>(serial("HT-88274"));
        right.put("replaces", part(first).text("identifiers.0.id"));
        right.put("endsAs", "WRONG");
        right.put("note", "Typing mistake");
        as(owner).post("/parts/" + first + "/identifiers", right).expect(201);
        assertEquals("WRONG", part(first).text("identifiers.1.status"));
        as(owner)
                .patch(
                        "/parts/" + second.id() + "/identifiers/" + second.text("identifiers.0.id"),
                        Map.of("status", "ACTIVE", "note", "Only this one has it"))
                .expect(200);
        assertEquals(List.of(0, 0), List.of(openWork(first), openWork(second.id())));
        assertEquals(List.of("BAT-0002"), found("HT-88214"));
        assertEquals(List.of(), found("HT-88275"), "a typing mistake leads nowhere");
        assertEquals("Number HT-88274 recorded", lastSentence(first));
        assertEquals(
                "Number HT-88214 counts again. Only this one has it", lastSentence(second.id()));
    }

    @Test
    void twoPeopleWithTheSameNumberAtTheSameMomentMakeOneBattery() throws Exception {
        var both = together(() -> status(serial("HT-5")), () -> status(serial("HT 5")));
        assertEquals(Set.of(201, 409), new TreeSet<>(both));
        var codes = together(() -> status(serial("HT-6")), () -> status(serial("HT-7")));
        assertEquals(List.of(201, 201), codes, "and two batteries never get the same code");
        assertEquals(
                List.of("BAT-0001", "BAT-0002", "BAT-0003"),
                all(as(owner).get("/parts").expect(200).at("items"), "code"));
    }

    private int status(Map<String, Object> number) {
        return as(owner).post("/parts", battery(number)).answer().status();
    }

    private static List<Integer> together(Callable<Integer> one, Callable<Integer> two)
            throws Exception {
        try (var pool = Executors.newFixedThreadPool(2)) {
            return List.of(pool.submit(one), pool.submit(two)).stream()
                    .map(f -> {
                        try {
                            return f.get();
                        } catch (Exception problem) {
                            throw new IllegalStateException(problem);
                        }
                    })
                    .toList();
        }
    }

    @Test
    void lettersAndDigitsThatLookAlikeAreAHintAndNeverARefusal() {
        UUID first = registered("HT-8821O").id();
        Answer check = numbers("HT-88210");
        assertEquals(List.of(), partsOf(check, "same"));
        assertEquals(List.of(first.toString()), partsOf(check, "alike"));
        assertEquals("BAT-0002", registered("HT-88210").text("code"));
        assertEquals(List.of("BAT-0001"), found("HT-8821O"));
        assertEquals(List.of("BAT-0002"), found("HT-88210"));
    }

    private Answer numbers(String value) {
        return as(owner)
                .get(
                        "/part-types/"
                                + type
                                + "/numbers?value="
                                + java.net.URLEncoder.encode(
                                        value, java.nio.charset.StandardCharsets.UTF_8))
                .expect(200);
    }

    private static List<String> partsOf(Answer check, String list) {
        return check.at(list).valueStream().map(m -> m.path("part").path("id").asString()).toList();
    }

    @Test
    void theSameNumberInAnotherOrganisationIsKnownAndNothingElse() {
        UUID mine = registered("HT-88214").id();
        Person other = person("Oscar Other");
        organisation(other, "Elsewhere");
        UUID theirs = as(other).post("/part-types", model("hx 41", "BATTERY")).expect(201).id();
        Map<String, Object> body =
                Map.of("typeId", theirs, "identifiers", List.of(serial("HT 88214")));
        Answer no = as(other).post("/parts", body).refused(409, "NUMBER_ALREADY_USED");
        assertTrue(no.text("detail").startsWith("Another organisation"), no.text("detail"));
        Answer check =
                as(other).get("/part-types/" + theirs + "/numbers?value=HT-88214").expect(200);
        assertTrue(check.at("elsewhere").asBoolean());
        assertEquals(0, check.at("same").size());

        Answer theirPart =
                as(other)
                        .post(
                                "/parts",
                                Map.of(
                                        "typeId",
                                        theirs,
                                        "identifiers",
                                        List.of(twice("HT 88214", "Bought at an auction"))))
                        .expect(201);
        assertTrue(theirPart.at("identifiers.0.alsoElsewhere").asBoolean());
        assertEquals(0, theirPart.at("identifiers.0.alsoOn").size());
        assertEquals(1, openWork(mine), "the first owner learns about it too");
        assertTrue(part(mine).at("identifiers.0.alsoElsewhere").asBoolean());
        assertEquals("BAT-0001", theirPart.text("code"), "each organisation counts for itself");
    }

    // 3. There is no number to read.

    @Test
    void withoutANumberSomebodySaysWhy() {
        Answer no = as(owner).post("/parts", battery()).refused(422, "VALUE_MISSING");
        assertEquals("noNumberReason", no.text("field"));
        as(owner).post("/parts", Map.of("typeId", type)).refused(422, "VALUE_MISSING");
        as(owner)
                .post("/parts", Map.of("typeId", type, "noNumberReason", "   "))
                .refused(400, "BAD_REQUEST");
        Answer part =
                as(owner)
                        .post(
                                "/parts",
                                Map.of("typeId", type, "noNumberReason", "The plate is gone"))
                        .expect(201);
        assertEquals(0, part.at("identifiers").size());
        assertEquals("The plate is gone", part.text("noNumberReason"));
        assertEquals(26, part.text("labels.0.token").length(), "the label is its identity now");
        assertEquals("Registered without a number. The plate is gone", lastSentence(part.id()));

        // The number turns up later, and is worn again after that.
        String number =
                as(owner)
                        .post("/parts/" + part.id() + "/identifiers", serial("HT-9"))
                        .expect(201)
                        .text("id");
        as(owner)
                .patch(
                        "/parts/" + part.id() + "/identifiers/" + number,
                        Map.of("status", "UNREADABLE", "note", "Worn off"))
                .expect(200);
        assertEquals("Number HT-9 can no longer be read. Worn off", lastSentence(part.id()));
        as(owner)
                .patch(
                        "/parts/" + part.id() + "/identifiers/" + number,
                        Map.of("status", "ACTIVE", "note", "Readable again"))
                .refused(400, "BAD_REQUEST");
        assertEquals(List.of("BAT-0001"), found("HT-9"), "it still leads to its battery");
    }

    // 4. The electronics are new, and the battery is not.

    @Test
    void newElectronicsCountFromZeroAndTheBatteryDoesNot() {
        UUID part =
                as(owner)
                        .post("/parts", battery(serial("HT-10"), number("ELECTRONICS_ID", "BMS-1")))
                        .expect(201)
                        .id();
        // The battery is older than AERIS, so its earlier tests may be entered too.
        as(owner)
                .seen(part(part).version())
                .patch("/parts/" + part, Map.of("battery", Map.of("manufacturedMonth", "2025-01")))
                .expect(200);
        UUID bench = bench();
        assertEquals("96", cycles(bench, part, 20, 96, "CYCLE_COUNT"));
        String old = part(part).text("identifiers.1.id");
        Map<String, Object> change = new HashMap<>();
        change.put("changedAt", daysAgo(10).toString());
        change.put("oldCycles", 90);
        change.put("note", "It lost the connection");
        change.put("replaces", old);
        change.put("newNumber", number("ELECTRONICS_ID", "BMS-2"));
        Answer fewer = electronics(part, change).refused(422, "OUT_OF_RANGE");
        assertEquals("oldCycles", fewer.text("field"));
        change.put("oldCycles", 100);
        change.put("changedAt", daysAgo(30).toString());
        assertEquals(
                "changedAt",
                electronics(part, change).refused(422, "OUT_OF_RANGE").text("field"),
                "a later test has a count already");
        change.put("changedAt", daysAgo(-1).toString());
        electronics(part, change).refused(422, "OUT_OF_RANGE");
        change.put("changedAt", daysAgo(10).toString());
        Answer done = electronics(part, change).expect(201);
        assertEquals(100, done.at("cyclesBefore").intValue());
        assertTrue(done.at("exact").asBoolean());

        Answer now = part(part);
        assertEquals(
                List.of("HT-10 ACTIVE", "BMS-2 ACTIVE", "BMS-1 REPLACED"),
                now.at("identifiers")
                        .valueStream()
                        .map(i -> i.path("value").asString() + " " + i.path("status").asString())
                        .toList());
        assertEquals(100, now.at("electronicsChanges.0.cyclesBefore").intValue());
        assertEquals("112", cycles(bench, part, 1, 12, "CYCLE_COUNT"), "12 on the display");
        Answer tests = as(owner).get("/parts/" + part + "/evidence").expect(200);
        assertEquals("12", measured(tests.at("items.0"), "CYCLE_COUNTER"));
        assertNull(
                measured(tests.at("items.1"), "CYCLE_COUNTER"), "the older test stays as it was");
        assertEquals(112, part(part).at("health.cycles").intValue());
        assertTrue(
                all(as(owner).get("/parts/" + part + "/history").expect(200).at("items"), "text")
                        .contains("New electronics after 100 cycles. It lost the connection"));

        // Nobody could read the second ones any more: AERIS takes the last number that it knows.
        Answer again =
                electronics(part, Map.of("changedAt", NOW.minusSeconds(60).toString())).expect(201);
        assertEquals(112, again.at("cyclesBefore").intValue());
        assertFalse(again.at("exact").asBoolean());
        assertTrue(
                as(owner)
                        .get("/parts/" + part + "/integrity")
                        .expect(200)
                        .at("intact")
                        .asBoolean());
    }

    @Test
    void onlyAerisWorksOutTheCounterAndOnlyBatteriesHaveOne() {
        UUID part = registered("HT-11").id();
        Map<String, Object> test = new HashMap<>(capacityTest(bench(), NOW.minusSeconds(60), 40));
        test.put("values", List.of(value("CYCLE_COUNTER", 5, "cycles")));
        Answer no =
                as(owner)
                        .post("/parts/" + part + "/evidence", test)
                        .refused(422, "UNKNOWN_PROPERTY");
        assertTrue(no.text("detail").contains("CYCLE_COUNT"), no.text("detail"));
        UUID motors = as(owner).post("/part-types", model("HM-12", "MOTOR")).expect(201).id();
        Answer motor =
                as(owner)
                        .post(
                                "/parts",
                                Map.of("typeId", motors, "identifiers", List.of(serial("M-1"))))
                        .expect(201);
        assertEquals("MOT-0001", motor.text("code"));
        electronics(motor.id(), Map.of("changedAt", NOW.toString()))
                .refused(422, "WRONG_PART_CATEGORY");
        as(owner)
                .seen(motor.version())
                .patch("/parts/" + motor.id(), Map.of("battery", Map.of("batchCode", "B-1")))
                .refused(422, "WRONG_PART_CATEGORY");
    }

    private Call electronics(UUID part, Map<String, Object> body) {
        return as(owner).post("/parts/" + part + "/electronics-changes", body);
    }

    private UUID bench() {
        return as(owner).post("/sources", tester()).expect(201).id();
    }

    private String cycles(UUID bench, UUID part, int daysAgo, int shown, String property) {
        Map<String, Object> test = new HashMap<>(capacityTest(bench, daysAgo(daysAgo), 38));
        List<Map<String, Object>> values = new java.util.ArrayList<>(values(38));
        values.add(value("CYCLE_COUNT", shown, "cycles"));
        test.put("values", values);
        Answer answer = as(owner).post("/parts/" + part + "/evidence", test).expect(201);
        return measured(answer.at("evidence"), property);
    }

    private static String measured(JsonNode test, String property) {
        return test.path("values")
                .valueStream()
                .filter(v -> v.path("property").asString().equals(property))
                .findFirst()
                .map(v -> v.path("value").asString())
                .orElse(null);
    }

    // Changing what is known

    @Test
    void aPartHasOneNumberOfAKindUntilTheNewOneTakesItsPlace() {
        Answer part = registered("HT-12");
        String address = "/parts/" + part.id() + "/identifiers";
        Answer no = as(owner).post(address, serial("HT-13")).refused(409, "ALREADY_EXISTS");
        assertTrue(no.text("detail").contains("HT-12"), no.text("detail"));
        Map<String, Object> next = new HashMap<>(serial("HT-13"));
        next.put("replaces", part.text("identifiers.0.id"));
        assertEquals(
                "note", as(owner).post(address, next).refused(422, "VALUE_MISSING").text("field"));
        next.put("note", "New plate from the maker");
        as(owner).post(address, next).expect(201);
        assertEquals("REPLACED", part(part.id()).text("identifiers.1.status"));
        assertEquals("New plate from the maker", part(part.id()).text("identifiers.1.note"));
        next.put("replaces", UUID.randomUUID());
        as(owner).post(address, next).refused(404, "NOT_FOUND");
        as(owner).post(address, number("OTHER", "A-1")).expect(201);
        as(owner).post(address, number("OTHER", "A-2")).expect(201);
        assertEquals("HT-13", as(owner).get("/parts").expect(200).text("items.0.serialNumber"));
    }

    @Test
    void theOldCodeAndTheOldFactsStayReadable() {
        Answer part = registered("HT-14");
        String address = "/parts/" + part.id();
        registered("HT-15");
        as(owner)
                .seen(part.version())
                .patch(address, Map.of("code", "bat-0002"))
                .refused(409, "ALREADY_EXISTS");
        Answer named =
                as(owner).seen(part.version()).patch(address, Map.of("code", "pack-7")).expect(200);
        assertEquals("PACK-7", named.text("code"));
        as(owner)
                .seen(part.version())
                .patch(address, Map.of("code", "PACK-8"))
                .refused(412, "VERSION_CHANGED");
        assertEquals(List.of("PACK-7"), found("BAT-0001"), "the old sticker still leads to it");
        assertEquals("New code. Before, it was BAT-0001", lastSentence(part.id()));

        Answer facts =
                as(owner)
                        .seen(named.version())
                        .patch(
                                address,
                                Map.of(
                                        "battery",
                                        Map.of(
                                                "manufacturedMonth",
                                                "2025-03",
                                                "firstUsedOn",
                                                "2025-06-10")))
                        .expect(200);
        as(owner)
                .seen(facts.version())
                .patch(
                        address,
                        Map.of(
                                "battery",
                                Map.of("manufacturedMonth", "2025-04", "batchCode", "B-7")))
                .expect(200);
        assertEquals(
                "Facts about the battery: made in April 2025, not March 2025; batch B-7; first used on 10 June 2025 taken away",
                lastSentence(part.id()));
        assertEquals(
                "PACK-7", as(owner).get(address).expect(200).text("code"), "the code did not move");
    }

    @Test
    void aGuestMayTestTheBatteryButNotSayWhichOneItIs() {
        Answer part = registered("HT-16");
        Person guest = person("Greta Guest");
        UUID shop = organisation(guest, "Shop");
        workshop.share(part.id(), organisation, shop, true);
        String address = "/parts/" + part.id();
        as(guest).get(address).expect(200);
        as(guest).post(address + "/identifiers", serial("X")).refused(403, "PERMISSION_MISSING");
        as(guest)
                .patch(
                        address + "/identifiers/" + part.text("identifiers.0.id"),
                        Map.of("status", "WRONG", "note", "No"))
                .refused(400, "BAD_REQUEST");
        as(guest)
                .patch(
                        address + "/identifiers/" + part.text("identifiers.0.id"),
                        Map.of("status", "WRONG", "note", "Not mine"))
                .refused(403, "PERMISSION_MISSING");
        as(guest)
                .seen(part.version())
                .patch(address, Map.of("code", "MINE"))
                .refused(403, "PERMISSION_MISSING");
        as(guest)
                .post(address + "/electronics-changes", Map.of("changedAt", NOW.toString()))
                .refused(403, "PERMISSION_MISSING");
        Person stranger = person("Sten Stranger");
        organisation(stranger, "Strangers");
        as(stranger).post(address + "/identifiers", serial("X")).refused(404, "NOT_FOUND");
        as(stranger).seen("\"1\"").patch(address, Map.of("code", "MINE")).refused(404, "NOT_FOUND");
        as(stranger)
                .post("/parts", Map.of("typeId", type, "noNumberReason", "Not my model"))
                .refused(404, "NOT_FOUND");
        Person auditor = member(as(owner), "Omar Auditor", "AUDITOR");
        as(auditor).post("/parts", battery(serial("HT-17"))).refused(403, "PERMISSION_MISSING");
    }
}
