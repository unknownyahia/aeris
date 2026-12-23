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
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** A partner may look, a shop gets the battery in hand, a buyer owns it. Everybody else sees nothing. */
class SharingApiTest extends ApiTest {
    private static final Instant NOW = Instant.now().truncatedTo(ChronoUnit.SECONDS);
    private Workshop workshop;
    private Person owner;
    private Person partner;
    private UUID organisation;
    private UUID shop;
    private UUID part;

    @BeforeEach
    void open() {
        workshop = new Workshop(admin);
        owner = person("Olivia Owner");
        partner = person("Peter Partner");
        organisation = organisation(owner, "Sharing");
        shop = organisation(partner, "Partner shop");
        part = workshop.part(organisation, workshop.model());
    }

    private Map<String, Object> permission(UUID to, boolean canAddEvidence) {
        Map<String, Object> body = new HashMap<>();
        body.put("toOrganisationId", to);
        body.put("partId", part);
        body.put("canAddEvidence", canAddEvidence);
        body.put("canChangeParts", false);
        body.put("purpose", "Second opinion");
        body.put("until", NOW.plus(30, ChronoUnit.DAYS).toString());
        return body;
    }

    private String address() {
        return "/parts/" + part;
    }

    private String version() {
        return as(owner).get(address()).expect(200).version();
    }

    private Call transfer(String version, Map<String, Object> body) {
        return as(owner).seen(version).post(address() + "/transfer", body);
    }

    private static List<String> words(Answer list, String field) {
        return list.at("items").valueStream().map(i -> i.path(field).asString()).toList();
    }

    @Test
    void aPartnerIsFoundOnlyWithItsCode() {
        Answer mine = as(partner).get("/partners").expect(200);
        String code = mine.text("yourCode");
        assertTrue(code.matches("[0-9A-Z]{5}-[0-9A-Z]{5}"), code);
        assertEquals(0, mine.at("items").size());
        Answer found =
                as(owner).get("/partners/" + code.toLowerCase().replace("-", "%20")).expect(200);
        assertEquals(shop, found.id());
        assertEquals("Partner shop", found.text("name"));
        as(owner).get("/partners/0000000000").refused(404, "NOT_FOUND");
        as(partner).get("/partners/" + code).refused(404, "NOT_FOUND");

        as(owner).post("/access-grants", permission(shop, false)).expect(201);
        assertEquals(
                List.of("Partner shop"), words(as(owner).get("/partners").expect(200), "name"));
        assertEquals(List.of("Sharing"), words(as(partner).get("/partners").expect(200), "name"));

        String next = as(partner).post("/partners/code", null).expect(200).text("yourCode");
        assertNotEquals(code, next);
        as(owner).get("/partners/" + code).refused(404, "NOT_FOUND");
        as(owner).get("/partners/" + next).expect(200);
        Person technician = member(as(partner), "Tina Technician", "TECHNICIAN");
        as(technician).post("/partners/code", null).refused(403, "PERMISSION_MISSING");
        as(technician).get("/partners/" + next).refused(403, "PERMISSION_MISSING");
    }

    @Test
    void aPermissionOpensOnePartUntilADateAndEndsAtOnce() {
        as(partner).get(address()).refused(404, "NOT_FOUND");
        Answer given = as(owner).post("/access-grants", permission(shop, false)).expect(201);
        assertEquals("GIVEN", given.text("direction"));
        assertEquals("Partner shop", given.text("partner.name"));
        assertEquals("Olivia Owner", given.text("by.name"));
        as(partner).get(address()).expect(200);
        UUID bench = as(partner).post("/sources", tester()).expect(201).id();
        as(partner)
                .post(address() + "/evidence", capacityTest(bench, NOW.minusSeconds(60), 34))
                .refused(403, "PERMISSION_MISSING");

        // A new permission takes the place of the old one.
        Answer more = as(owner).post("/access-grants", permission(shop, true)).expect(201);
        as(partner)
                .post(address() + "/evidence", capacityTest(bench, NOW.minusSeconds(60), 34))
                .expect(201);
        Answer list = as(owner).get("/access-grants?direction=GIVEN&partId=" + part).expect(200);
        assertEquals(List.of(more.text("id"), given.text("id")), words(list, "id"));
        assertTrue(list.at("items.0.withdrawnAt").isNull());
        assertFalse(list.at("items.1.withdrawnAt").isNull());
        Answer received = as(partner).get("/access-grants?direction=RECEIVED").expect(200);
        assertEquals("RECEIVED", received.text("items.0.direction"));
        assertEquals("Sharing", received.text("items.0.partner.name"));
        assertTrue(received.at("items.0.by").isNull(), "no names of people of the other side");
        assertEquals(
                0,
                as(partner).get("/access-grants?direction=GIVEN").expect(200).at("items").size());

        as(partner).delete("/access-grants/" + more.id()).refused(404, "NOT_FOUND");
        as(owner).delete("/access-grants/" + more.id()).expect(204);
        as(owner).delete("/access-grants/" + more.id()).expect(204);
        as(partner).get(address()).refused(404, "NOT_FOUND");
        assertNotEquals(
                "",
                as(partner).get("/access-grants").expect(200).text("items.0.part.code"),
                "whoever has tested a battery still knows its name");
        assertEquals(
                "No longer shared with Partner shop",
                as(owner).get(address() + "/history").expect(200).text("items.0.text"));
    }

    @Test
    void aPermissionWithMistakesIsRefusedInPlainWords() {
        Map<String, Object> body = permission(shop, false);
        body.put("until", NOW.minusSeconds(60).toString());
        body.put("canChangeParts", true);
        Answer wrong = as(owner).post("/access-grants", body).refused(422, "OUT_OF_RANGE");
        assertEquals(2, wrong.at("problems").size());
        body = permission(shop, false);
        body.put("until", NOW.plus(400, ChronoUnit.DAYS).toString());
        as(owner).post("/access-grants", body).refused(422, "OUT_OF_RANGE");
        body = permission(shop, false);
        body.put("droneId", UUID.randomUUID());
        as(owner).post("/access-grants", body).refused(400, "BAD_REQUEST");
        as(owner)
                .post("/access-grants", permission(UUID.randomUUID(), false))
                .refused(404, "NOT_FOUND");
        as(owner).post("/access-grants", permission(organisation, false)).refused(404, "NOT_FOUND");
        Map<String, Object> theirs = permission(organisation, false);
        as(partner).post("/access-grants", theirs).refused(404, "NOT_FOUND");
        workshop.share(part, organisation, shop, true);
        as(partner).post("/access-grants", theirs).refused(403, "PERMISSION_MISSING");
        Person technician = member(as(owner), "Tina Technician", "TECHNICIAN");
        as(technician)
                .post("/access-grants", permission(shop, false))
                .refused(403, "PERMISSION_MISSING");
    }

    @Test
    void aDroneIsSharedToo() {
        UUID drone = workshop.drone(organisation);
        Map<String, Object> body = permission(shop, true);
        body.remove("partId");
        body.put("droneId", drone);
        body.put("canChangeParts", true);
        Answer given = as(owner).post("/access-grants", body).expect(201);
        assertEquals(drone.toString(), given.text("drone.id"));
        assertTrue(given.at("part").isNull());
        as(partner).get("/drones/" + drone + "/history").expect(200);
        assertNotEquals(
                "", as(partner).get("/access-grants").expect(200).text("items.0.drone.code"));
        as(owner).delete("/access-grants/" + given.id()).expect(204);
        assertEquals(
                "",
                as(partner).get("/access-grants").expect(200).text("items.0.drone.code"),
                "afterwards not even the name is left");
        as(owner).post("/access-grants", body).expect(201);
        body.put("toOrganisationId", organisation);
        as(partner).post("/access-grants", body).refused(403, "PERMISSION_MISSING");
        body.put("droneId", UUID.randomUUID());
        as(partner).post("/access-grants", body).refused(404, "NOT_FOUND");
    }

    @Test
    void aShopGetsTheBatteryInHandAndGivesItBack() {
        String key = UUID.randomUUID().toString();
        String version = version();
        Map<String, Object> body = Map.of("newHolderId", shop, "reason", "Two weak cells");
        as(owner)
                .with("Idempotency-Key", key)
                .seen(version)
                .post(address() + "/transfer", body)
                .expect(204);
        as(owner)
                .with("Idempotency-Key", key)
                .seen(version)
                .post(address() + "/transfer", body)
                .expect(204);
        Answer mine = as(owner).get(address()).expect(200);
        assertEquals("WITH_OTHER_ORGANISATION", mine.text("where.state"));
        assertEquals("Partner shop", mine.text("holder.name"));
        // Whoever has it in hand may say what it is, but not give it away.
        Answer theirs = as(partner).get(address()).expect(200);
        as(partner)
                .post(
                        address() + "/identifiers",
                        Map.of("scheme", "ELECTRONICS_ID", "value", "BMS-7"))
                .expect(201);
        as(partner)
                .seen(theirs.version())
                .post(
                        address() + "/transfer",
                        Map.of("newHolderId", organisation, "reason", "Done"))
                .refused(403, "PERMISSION_MISSING");
        transfer(version, Map.of("newHolderId", organisation, "reason", "Repaired"))
                .refused(412, "VERSION_CHANGED");
        transfer(version(), Map.of("newHolderId", organisation, "reason", "Repaired")).expect(204);
        assertEquals("IN_STOCK", as(owner).get(address()).expect(200).text("where.state"));
        as(partner).get(address()).refused(404, "NOT_FOUND");
        transfer(version(), Map.of("newHolderId", organisation, "reason", "Again"))
                .refused(400, "BAD_REQUEST");
        assertEquals(
                "Back from Partner shop. Repaired",
                as(owner).get(address() + "/history").expect(200).text("items.0.text"));
    }

    @Test
    void aSaleTakesTheHistoryAlongAndEndsWhatTheOldOwnerAllowed() {
        Person guest = person("Greta Guest");
        UUID insurer = organisation(guest, "Insurer");
        as(owner).post("/access-grants", permission(insurer, false)).expect(201);
        as(guest).get(address()).expect(200);
        UUID drone = workshop.drone(organisation);
        UUID installation = workshop.install(part, drone, NOW.minus(5, ChronoUnit.DAYS));
        Map<String, Object> sale = Map.of("newOwnerId", shop, "reason", "Sold for storage");
        transfer(version(), sale).refused(409, "PART_IS_INSTALLED");
        workshop.remove(installation, NOW.minus(1, ChronoUnit.DAYS));
        transfer(version(), Map.of("reason", "To whom?")).refused(400, "BAD_REQUEST");
        transfer(version(), Map.of("newOwnerId", UUID.randomUUID(), "reason", "To nobody"))
                .refused(404, "NOT_FOUND");
        transfer(version(), sale).expect(204);
        as(owner).get(address()).refused(404, "NOT_FOUND");
        as(guest).get(address()).refused(404, "NOT_FOUND");
        Answer bought = as(partner).get(address()).expect(200);
        assertEquals("Partner shop", bought.text("owner.name"));
        assertEquals("Partner shop", bought.text("holder.name"));
        assertTrue(
                words(as(partner).get(address() + "/history").expect(200), "text")
                        .contains("Sold to Partner shop. Sold for storage"));
        assertEquals(
                List.of("Partner shop"),
                words(as(owner).get("/partners").expect(200), "name").stream()
                        .filter(n -> n.equals("Partner shop"))
                        .toList(),
                "a buyer is a partner that is known from now on");
    }
}
