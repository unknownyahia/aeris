package aeris.parts;

import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The sticker on a battery: what it opens, for whom, and what happens when it is lost. */
class LabelApiTest extends ApiTest {
    private Workshop workshop;
    private Person owner;
    private UUID organisation;
    private UUID model;
    private UUID battery;
    private String token;

    /** Every test has its own numbers, because all of them share one model. */
    private final String mark = UUID.randomUUID().toString().substring(0, 8);

    @BeforeEach
    void open() {
        workshop = new Workshop(admin);
        owner = person("Olivia Owner");
        organisation = organisation(owner, "Labels");
        model = workshop.model();
        Answer part = register("LA-1");
        battery = part.id();
        token = part.text("labels.0.token");
    }

    private Answer register(String number) {
        return as(owner)
                .post(
                        "/parts",
                        Map.of(
                                "typeId",
                                model,
                                "identifiers",
                                List.of(Map.of("scheme", "MAKER_SERIAL", "value", mark + number))))
                .expect(201);
    }

    private Answer replace(Person person, String reason) {
        return as(person).post("/parts/" + battery + "/labels", Map.of("reason", reason)).answer();
    }

    private static List<String> codes(Answer list) {
        return list.at("items")
                .valueStream()
                .map(i -> i.path("part").path("code").asString())
                .toList();
    }

    @Test
    void aNewLabelTakesThePlaceOfALostOne() {
        assertEquals(battery, as(owner).get("/labels/" + token).expect(200).id());
        Answer made =
                as(owner)
                        .post(
                                "/parts/" + battery + "/labels",
                                Map.of("reason", "Lost in the field"))
                        .expect(201);
        String now = made.text("token");
        assertNotEquals(token, now);
        assertTrue(made.text("url").endsWith("/p/" + now), made.text("url"));
        as(owner).get("/labels/" + token).refused(404, "NOT_FOUND");
        as(null).get("/public/passports/" + token).refused(404, "NOT_FOUND");
        assertEquals(battery, as(owner).get("/labels/" + now).expect(200).id());

        Answer part = as(owner).get("/parts/" + battery).expect(200);
        assertEquals(now, part.text("labels.0.token"));
        assertTrue(part.at("labels.0.voidedAt").isNull());
        assertEquals(token, part.text("labels.1.token"));
        assertEquals("Lost in the field", part.text("labels.1.reason"));
        assertEquals("Olivia Owner", part.text("labels.1.voidedBy.name"));
        assertEquals(
                "New label, and the old one opens nothing any more. Lost in the field",
                as(owner).get("/parts/" + battery + "/history").expect(200).text("items.0.text"));
        assertTrue(
                as(owner)
                        .get("/parts/" + battery + "/integrity")
                        .expect(200)
                        .at("intact")
                        .asBoolean());
    }

    @Test
    void theSameRequestTwiceMakesOneLabel() {
        var caller = as(owner).with("Idempotency-Key", "one-label-" + battery);
        String path = "/parts/" + battery + "/labels";
        String first = caller.post(path, Map.of("reason", "Lost")).expect(201).text("token");
        assertEquals(first, caller.post(path, Map.of("reason", "Lost")).expect(201).text("token"));
        assertEquals(2, as(owner).get("/parts/" + battery).expect(200).at("labels").size());
        assertEquals(
                List.of("reason"),
                as(owner)
                        .post(path, Map.of("reason", "x"))
                        .refused(400, "BAD_REQUEST")
                        .at("problems")
                        .valueStream()
                        .map(p -> p.path("field").asString())
                        .toList());
    }

    @Test
    void aScannerAndAPersonFindTheBatteryWithIt() {
        String shortCode = token.substring(0, 8) + "%20" + token.substring(8, 16).toLowerCase();
        assertEquals(battery, as(owner).get("/labels/" + shortCode).expect(200).id());
        register("LA-2");
        for (String typed :
                List.of(
                        "http://localhost:3206/p/" + token,
                        "HTTPS://AERIS.EXAMPLE/P/" + token,
                        token.substring(0, 16))) {
            Answer found = as(owner).get("/parts?search=" + typed.replace("/", "%2F")).expect(200);
            assertEquals(1, found.at("items").size(), typed);
            assertEquals(battery, UUID.fromString(found.text("items.0.id")));
        }
        as(owner).get("/labels/" + "0".repeat(26)).refused(404, "NOT_FOUND");
    }

    @Test
    void onlyWhoeverHasTheBatteryInHandMakesANewOne() {
        Person guest = person("Gina Guest");
        UUID shop = organisation(guest, "Shop");
        as(guest).get("/labels/" + token).refused(404, "NOT_FOUND");
        assertEquals(404, replace(guest, "Lost").status());
        workshop.share(battery, organisation, shop, true);
        assertEquals(battery, as(guest).get("/labels/" + token).expect(200).id());
        assertEquals("PERMISSION_MISSING", replace(guest, "Lost").text("code"));
        assertEquals(List.of(), codes(as(guest).get("/labels").expect(200)));

        Person auditor = member(as(owner), "Omar Auditor", "AUDITOR");
        assertEquals("PERMISSION_MISSING", replace(auditor, "Lost").text("code"));
        assertEquals(1, as(auditor).get("/labels").expect(200).at("items").size());

        // The battery is sold, and its label goes along.
        String version = as(owner).get("/parts/" + battery).expect(200).version();
        as(owner)
                .seen(version)
                .post(
                        "/parts/" + battery + "/transfer",
                        Map.of("newOwnerId", shop, "reason", "Sold"))
                .expect(204);
        assertEquals(battery, as(guest).get("/labels/" + token).expect(200).id());
        as(owner).get("/labels/" + token).refused(404, "NOT_FOUND");
        assertEquals(201, replace(guest, "Our own label").status());
    }

    @Test
    void manyLabelsAreListedForPrintingTheNewestBatteryFirst() {
        for (int n = 2; n <= 5; n++) register("LA-" + n);
        Answer all = as(owner).get("/labels?category=BATTERY").expect(200);
        assertEquals(
                List.of("BAT-0005", "BAT-0004", "BAT-0003", "BAT-0002", "BAT-0001"), codes(all));
        assertTrue(all.text("items.0.url").endsWith("/p/" + all.text("items.0.token")));
        Answer first = as(owner).get("/labels?limit=2").expect(200);
        Answer next = as(owner).get("/labels?limit=2&cursor=" + first.text("next")).expect(200);
        assertEquals(List.of("BAT-0003", "BAT-0002"), codes(next));
        assertEquals(
                List.of("BAT-0004"),
                codes(as(owner).get("/labels?search=" + mark + "la%204").expect(200)));
        assertEquals(List.of(), codes(as(owner).get("/labels?category=MOTOR").expect(200)));
        replace(owner, "Cannot be read");
        Answer again = as(owner).get("/labels?search=BAT-0001").expect(200);
        assertEquals(1, again.at("items").size(), "only the label that works");
        assertNotEquals(token, again.text("items.0.token"));
    }
}
