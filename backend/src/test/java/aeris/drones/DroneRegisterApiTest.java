package aeris.drones;

import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** The drones of a customer: kinds of drones, new ones, many at once, and what changes about a drone itself. */
class DroneRegisterApiTest extends ApiTest {
    private Workshop shop;
    private Person owner;
    private Person technician;
    private UUID organisation;
    private UUID model;

    @BeforeEach
    void aCompanyWithOneKindOfDrone() {
        shop = new Workshop(admin);
        owner = person("Owner of a fleet");
        organisation = organisation(owner, "Fleet");
        technician = member(as(owner).in(organisation), "Technician of a fleet", "TECHNICIAN");
        model = as(owner).post("/drone-models", kind("Halden", "Quad", 1, 4)).expect(201).id();
    }

    private static Map<String, Object> kind(String maker, String name, int batteries, int motors) {
        return Map.of("maker", maker, "name", name, "batteries", batteries, "motors", motors);
    }

    private Map<String, Object> names(String code, String number) {
        return new HashMap<>(Map.of("modelId", model, "code", code, "serialNumber", number));
    }

    private Answer add(String code, String number) {
        return as(technician).post("/drones", names(code, number)).expect(201);
    }

    private UUID fleet(String code) {
        return as(owner)
                .post("/fleets", Map.of("code", code, "name", code + " farm"))
                .expect(201)
                .id();
    }

    /** From now on, this person works with one fleet only. */
    private void limit(Person person, UUID fleet) {
        String member =
                as(owner)
                        .get("/members")
                        .expect(200)
                        .at("items")
                        .valueStream()
                        .filter(m -> m.get("person").get("name").asString().equals(person.name()))
                        .findFirst()
                        .orElseThrow()
                        .get("id")
                        .asString();
        as(owner)
                .patch("/members/" + member, Map.of("role", "TECHNICIAN", "fleets", List.of(fleet)))
                .expect(200);
    }

    private static List<String> texts(JsonNode list, String field) {
        return list.valueStream().map(item -> item.get(field).asString()).toList();
    }

    @Test
    void aKindOfDroneSaysWhatGoesIntoIt() {
        Answer quad = as(technician).get("/drone-models").expect(200);
        JsonNode mine =
                quad.at("items")
                        .valueStream()
                        .filter(m -> m.get("id").asString().equals(model.toString()))
                        .findFirst()
                        .orElseThrow();
        assertEquals("YOURS", mine.get("whose").asString());
        assertEquals(
                List.of("Battery", "Motor 1", "Motor 2", "Motor 3", "Motor 4"),
                texts(mine.get("places"), "name"));
        assertTrue(
                texts(quad.at("items"), "whose").contains("SHARED"),
                "and those that come with AERIS");

        as(owner)
                .post("/drone-models", kind("HALDEN", "quad", 2, 0))
                .refused(409, "ALREADY_EXISTS");
        as(technician)
                .post("/drone-models", kind("Halden", "Hexa", 2, 6))
                .refused(403, "PERMISSION_MISSING");
        as(owner).post("/drone-models", kind("Halden", "Octo", 0, 8)).refused(400, "BAD_REQUEST");

        // Twelve motors stand in the order in which people count.
        Answer many = as(owner).post("/drone-models", kind("Halden", "Big", 2, 12)).expect(201);
        List<String> places = texts(many.at("places"), "code");
        assertEquals(List.of("BATTERY_1", "BATTERY_2", "MOTOR_1"), places.subList(0, 3));
        assertEquals("MOTOR_12", places.getLast());

        Person stranger = person("Owner somewhere else");
        organisation(stranger, "Elsewhere");
        assertFalse(
                texts(as(stranger).get("/drone-models").expect(200).at("items"), "id")
                        .contains(model.toString()));
        as(stranger)
                .seen("\"1\"")
                .put("/drone-models/" + model, kind("Mine", "Quad", 1, 0))
                .refused(404, "NOT_FOUND");
        as(stranger).post("/drones", names("AX-01", "1")).refused(404, "NOT_FOUND");
        as(stranger).post("/drone-models", kind("Halden", "Quad", 1, 4)).expect(201);
    }

    @Test
    void aKindOfDroneCanGrowButNeverForgetsAPlaceThatWasUsed() {
        UUID drone = add("AX-01", "Q-1").id();
        String path = "/drone-models/" + model;
        Answer grown = as(owner).seen("\"1\"").put(path, kind("Halden", "Quad", 2, 0)).expect(200);
        assertEquals(List.of("Battery 1", "Battery 2"), texts(grown.at("places"), "name"));
        assertEquals("1", grown.text("drones"));
        as(owner)
                .seen("\"1\"")
                .put(path, kind("Halden", "Quad", 2, 0))
                .refused(412, "VERSION_CHANGED");

        shop.install(
                shop.part(organisation, shop.model()),
                drone,
                "BATTERY_2",
                Instant.now().minusSeconds(60));
        Answer no =
                as(owner)
                        .seen(grown.version())
                        .put(path, kind("Halden", "Quad", 1, 0))
                        .refused(422, "OUT_OF_RANGE");
        assertEquals("batteries", no.text("field"));
        assertTrue(no.text("detail").contains("Battery 2"), no.text("detail"));
        Answer renamed =
                as(owner)
                        .seen(grown.version())
                        .put(path, kind("Halden", "Quad S", 2, 2))
                        .expect(200);
        assertEquals("Quad S", renamed.text("name"));
        assertEquals("true", renamed.text("places.1.used"));

        String shared =
                as(owner)
                        .get("/drone-models")
                        .expect(200)
                        .at("items")
                        .valueStream()
                        .filter(m -> m.get("whose").asString().equals("SHARED"))
                        .findFirst()
                        .orElseThrow()
                        .get("id")
                        .asString();
        as(owner)
                .seen("\"1\"")
                .put("/drone-models/" + shared, kind("Mine", "Now", 1, 0))
                .refused(403, "PERMISSION_MISSING");
    }

    /** A model that came another way has other codes, and places that somebody named. */
    @Test
    void aKindOfDroneKeepsTheCodesAndNamesOfItsPlaces() {
        for (var place :
                Map.of("BATTERY_1", "BATTERY_PRIMARY", "MOTOR_1", "MOTOR_FRONT").entrySet())
            admin.sql(
                            "UPDATE product_slot_definition SET slot_code = ? WHERE product_model_id = ? AND slot_code = ?")
                    .params(place.getValue(), model, place.getKey())
                    .update();
        admin.sql(
                        "UPDATE product_slot_definition SET display_name = 'Front left' WHERE product_model_id = ? AND slot_code = 'MOTOR_2'")
                .param(model)
                .update();
        admin.sql(
                        "INSERT INTO product_slot_definition (product_model_id, slot_code, display_name, expected_category, mandatory) VALUES (?, 'CAMERA', 'Camera', 'CAMERA', false)")
                .param(model)
                .update();
        UUID drone = add("AX-01", "Q-1").id();
        shop.install(
                shop.part(organisation, shop.model()),
                drone,
                "BATTERY_PRIMARY",
                Instant.now().minusSeconds(60));
        Answer grown =
                as(owner)
                        .seen("\"1\"")
                        .put("/drone-models/" + model, kind("Halden", "Quad S", 2, 5))
                        .expect(200);
        assertEquals(
                List.of(
                        "BATTERY_PRIMARY: Battery 1",
                        "BATTERY_2: Battery 2",
                        "CAMERA: Camera",
                        "MOTOR_FRONT: Motor 1",
                        "MOTOR_2: Front left",
                        "MOTOR_3: Motor 3",
                        "MOTOR_4: Motor 4",
                        "MOTOR_5: Motor 5"),
                named(grown.at("places")));
        // The order is the same in the drone, and an empty place at the end can go again.
        assertEquals(
                named(grown.at("places")),
                named(as(owner).get("/drones/" + drone).expect(200).at("slots")));
        Answer again =
                as(owner)
                        .seen(grown.version())
                        .put("/drone-models/" + model, kind("Halden", "Quad", 1, 2))
                        .expect(200);
        assertEquals(
                List.of(
                        "BATTERY_PRIMARY: Battery",
                        "CAMERA: Camera",
                        "MOTOR_FRONT: Motor 1",
                        "MOTOR_2: Front left"),
                named(again.at("places")));
    }

    private static List<String> named(JsonNode places) {
        return places.valueStream()
                .map(p -> p.get("code").asString() + ": " + p.get("name").asString())
                .toList();
    }

    @Test
    void aDroneComesInWithItsCodeItsNumberAndItsFleet() {
        UUID north = fleet("NORTH");
        Map<String, Object> asked = names("ax-13", " HX7 0013 ");
        asked.put("fleetId", north);
        Answer drone = as(technician).post("/drones", asked).expect(201);
        assertEquals("AX-13", drone.text("code"));
        assertEquals("HX7 0013", drone.text("serialNumber"));
        assertEquals("Halden", drone.text("model.maker"));
        assertEquals("NORTH farm", drone.text("fleet.name"));
        assertEquals("5", String.valueOf(drone.at("slots").size()));
        assertEquals("\"1\"", drone.version());

        // Both mistakes at once, and the number is the same one however it is written.
        Answer no =
                as(technician)
                        .post("/drones", names("AX-13", "hx7-0013"))
                        .refused(409, "ALREADY_EXISTS");
        assertEquals(List.of("code", "serialNumber"), texts(no.at("problems"), "field"));
        assertTrue(no.text("problems.1.detail").contains("AX-13"), no.text("problems.1.detail"));

        // Somebody else has an AX-13 as well, and nobody learns that.
        Person other = person("Owner of another fleet");
        organisation(other, "Another fleet");
        UUID same = as(other).post("/drone-models", kind("Halden", "Quad", 1, 0)).expect(201).id();
        as(other)
                .post(
                        "/drones",
                        Map.of("modelId", same, "code", "AX-13", "serialNumber", "HX7 0013"))
                .expect(201);
        as(other)
                .post(
                        "/drones",
                        Map.of(
                                "modelId",
                                same,
                                "code",
                                "AX-14",
                                "serialNumber",
                                "14",
                                "fleetId",
                                north))
                .refused(404, "NOT_FOUND");
        String history =
                as(owner)
                        .get("/drones/" + drone.id() + "/history")
                        .expect(200)
                        .text("items.0.text");
        assertEquals("Registered", history);
    }

    @Test
    void manyDronesComeInTogetherOrNotAtAll() {
        add("AX-03", "N-3");
        List<Map<String, String>> lines = new ArrayList<>();
        IntStream.rangeClosed(1, 40)
                .forEach(n ->
                        lines.add(
                                Map.of("code", "AX-%02d".formatted(n), "serialNumber", "N-" + n)));
        lines.set(6, Map.of("code", "AX-05", "serialNumber", "N-8"));
        Map<String, Object> asked = Map.of("modelId", model, "drones", lines);
        Answer no = as(technician).post("/drones/many", asked).refused(409, "ALREADY_EXISTS");
        assertEquals(
                List.of(
                        "drones.2.code",
                        "drones.2.serialNumber",
                        "drones.6.code",
                        "drones.7.serialNumber"),
                texts(no.at("problems"), "field"));
        assertEquals("This code stands in line 5 too.", no.text("problems.2.detail"));
        assertEquals(
                "1", as(owner).get("/drones").expect(200).text("counts.all"), "nothing came in");

        lines.set(6, Map.of("code", "AX-07", "serialNumber", "N-7"));
        lines.remove(2);
        Answer added =
                as(technician)
                        .post("/drones/many", Map.of("modelId", model, "drones", lines))
                        .expect(201);
        assertEquals("39", added.text("added"));
        Answer list = as(owner).get("/drones?limit=200").expect(200);
        assertEquals("40", list.text("counts.all"));
        assertEquals("AX-01", list.text("items.0.code"));
        UUID one = UUID.fromString(list.text("items.0.id"));
        assertEquals(
                "true", as(owner).get("/drones/" + one + "/integrity").expect(200).text("intact"));
        as(technician)
                .post("/drones/many", Map.of("modelId", model, "drones", List.of()))
                .refused(400, "BAD_REQUEST");
    }

    @Test
    void anotherCodeOrARightNumberLeavesTheOldOneInTheHistory() {
        Answer drone = add("AX-01", "N-1");
        add("AX-02", "N-2");
        String path = "/drones/" + drone.id();
        as(technician)
                .seen("\"1\"")
                .patch(path, Map.of("code", "AX-02"))
                .refused(409, "ALREADY_EXISTS");
        Answer changed =
                as(technician)
                        .seen("\"1\"")
                        .patch(
                                path,
                                Map.of(
                                        "code",
                                        "AX-21",
                                        "serialNumber",
                                        "N-1B",
                                        "reason",
                                        "The plate was dirty"))
                        .expect(200);
        assertEquals("AX-21 N-1B", changed.text("code") + " " + changed.text("serialNumber"));
        assertEquals("\"2\"", changed.version());
        as(technician)
                .seen("\"1\"")
                .patch(path, Map.of("code", "AX-22"))
                .refused(412, "VERSION_CHANGED");
        assertEquals(
                "\"2\"",
                as(technician)
                        .seen("\"2\"")
                        .patch(path, Map.of("code", "ax-21"))
                        .expect(200)
                        .version(),
                "nothing new is no change");

        List<String> history =
                texts(as(owner).get(path + "/history").expect(200).at("items"), "text");
        assertTrue(
                history.contains("New code AX-21. Before, it was AX-01. The plate was dirty"),
                history.toString());
        assertTrue(
                history.contains("The number is N-1B, and not N-1. The plate was dirty"),
                history.toString());
        assertEquals("true", as(owner).get(path + "/integrity").expect(200).text("intact"));
        assertEquals(
                "Number put right", lastChange("AX-21").replace("New code", "Number put right"));
        assertEquals(
                "AX-21",
                as(owner).get("/drones?search=ax01").expect(200).text("items.0.code"),
                "the old code may still stand on it");
    }

    private String lastChange(String code) {
        return as(owner).get("/drones?search=" + code).expect(200).text("items.0.lastChange.text");
    }

    @Test
    void whoWorksWithSomeFleetsPutsNewDronesIntoThem() {
        UUID north = fleet("NORTH");
        UUID south = fleet("SOUTH");
        Person limited =
                member(as(owner).in(organisation), "Technician of the north", "TECHNICIAN");
        limit(limited, north);
        assertEquals(0, as(owner).get("/me").expect(200).at("fleets").size(), "all of them");
        assertEquals(north.toString(), as(limited).get("/me").expect(200).text("fleets.0"));
        add("AX-01", "N-1");
        Map<String, Object> asked = names("AX-02", "N-2");
        assertEquals(
                "fleetId",
                as(limited).post("/drones", asked).refused(422, "VALUE_MISSING").text("field"));
        asked.put("fleetId", south);
        as(limited).post("/drones", asked).refused(422, "VALUE_MISSING");
        asked.put("fleetId", north);
        Answer mine = as(limited).post("/drones", asked).expect(201);
        assertEquals("1", as(limited).get("/drones").expect(200).text("counts.all"));

        // AX-01 is in no fleet, so this person does not see it. The refusal says why it can be.
        asked.put("code", "AX-01");
        asked.put("serialNumber", "N-9");
        Answer no = as(limited).post("/drones", asked).refused(409, "ALREADY_EXISTS");
        assertTrue(no.text("detail").contains("a fleet that you do not see"), no.text("detail"));

        String path = "/drones/" + mine.id();
        Map<String, Object> away = new HashMap<>();
        away.put("fleetId", south);
        as(limited).seen("\"1\"").put(path + "/fleet", away).refused(403, "PERMISSION_MISSING");
        assertEquals(
                "SOUTH farm",
                as(owner).seen("\"1\"").put(path + "/fleet", away).expect(200).text("fleet.name"));
        as(limited).get(path).refused(404, "NOT_FOUND");
        away.put("fleetId", null);
        Answer none = as(owner).seen("\"2\"").put(path + "/fleet", away).expect(200);
        assertTrue(none.at("fleet").isNull());
        as(owner).seen("\"3\"").put(path + "/fleet", Map.of()).refused(400, "BAD_REQUEST");
        List<String> history =
                texts(as(owner).get(path + "/history").expect(200).at("items"), "text");
        assertEquals(
                List.of(
                        "Taken out of the fleet SOUTH farm",
                        "Moved from NORTH farm to SOUTH farm",
                        "Registered"),
                history);
    }

    @Test
    void whatIsStillInADroneCanComeOutInTheSameStep() {
        String path = "/drones/" + add("AX-01", "N-1").id();
        UUID battery = shop.part(organisation, shop.model());
        Map<String, Object> in = new HashMap<>();
        in.put("partId", battery);
        String version =
                as(technician)
                        .seen("\"1\"")
                        .put(path + "/slots/BATTERY_1", in)
                        .expect(200)
                        .version();
        Map<String, Object> crash =
                Map.of("inUse", false, "takeOut", true, "reason", "It fell into the sea");
        Answer gone = as(owner).seen(version).put(path + "/use", crash).expect(200);
        assertFalse(gone.at("inUse").asBoolean());
        assertTrue(gone.at("slots.0.part").isNull());
        assertEquals(
                "IN_STOCK", as(owner).get("/parts/" + battery).expect(200).text("where.state"));
        List<String> history =
                texts(as(owner).get(path + "/history").expect(200).at("items"), "text");
        assertEquals(4, history.size(), history.toString());
        assertEquals("Taken out of use. It fell into the sea", history.getFirst());
        assertTrue(history.get(1).endsWith("It fell into the sea"), history.toString());
        assertEquals("true", as(owner).get(path + "/integrity").expect(200).text("intact"));
    }

    @Test
    void aDroneGoesOutOfUseWhenNothingIsInItAnyMore() {
        Answer drone = add("AX-01", "N-1");
        String path = "/drones/" + drone.id();
        UUID battery = shop.part(organisation, shop.model());
        UUID north = fleet("NORTH");
        Answer sorted =
                as(owner)
                        .seen(drone.version())
                        .put(path + "/fleet", Map.of("fleetId", north))
                        .expect(200);
        assertEquals("1", as(owner).get("/fleets").expect(200).text("items.0.drones"));
        Map<String, Object> in = new HashMap<>();
        in.put("partId", battery);
        Answer filled =
                as(technician)
                        .seen(sorted.version())
                        .put(path + "/slots/BATTERY_1", in)
                        .expect(200);
        Map<String, Object> crash = Map.of("inUse", false, "reason", "It fell into the sea");
        as(technician)
                .seen(filled.version())
                .put(path + "/use", crash)
                .refused(403, "PERMISSION_MISSING");
        Answer no =
                as(owner)
                        .seen(filled.version())
                        .put(path + "/use", crash)
                        .refused(409, "PART_IS_INSTALLED");
        assertTrue(no.text("detail").contains("is still in it"), no.text("detail"));
        in.put("partId", null);
        Answer empty =
                as(technician)
                        .seen(filled.version())
                        .put(path + "/slots/BATTERY_1", in)
                        .expect(200);

        Answer gone = as(owner).seen(empty.version()).put(path + "/use", crash).expect(200);
        assertFalse(gone.at("inUse").asBoolean());
        assertEquals("0", as(owner).get("/drones").expect(200).text("counts.all"));
        assertEquals("0", as(owner).get("/fleets").expect(200).text("items.0.drones"));
        assertEquals("Out of use", lastChange("AX-01"), "a search still finds it");
        in.put("partId", battery);
        as(technician)
                .seen(gone.version())
                .put(path + "/slots/BATTERY_1", in)
                .refused(409, "PART_NOT_AVAILABLE");

        Answer back =
                as(owner)
                        .seen(gone.version())
                        .put(path + "/use", Map.of("inUse", true, "reason", "It was another one"))
                        .expect(200);
        as(technician).seen(back.version()).put(path + "/slots/BATTERY_1", in).expect(200);
        List<String> history =
                texts(as(owner).get(path + "/history").expect(200).at("items"), "text");
        assertTrue(history.contains("Taken out of use. It fell into the sea"), history.toString());
        assertTrue(history.contains("In use again. It was another one"), history.toString());
        assertEquals("true", as(owner).get(path + "/integrity").expect(200).text("intact"));
    }
}
