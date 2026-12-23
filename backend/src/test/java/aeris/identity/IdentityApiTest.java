package aeris.identity;

import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.SignInService;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** People, organisations, invitations and fleets, asked over the web like the website does it. */
class IdentityApiTest extends ApiTest {
    private static final Map<String, String> SHOP =
            Map.of("name", "Al Wakra Drone Repair", "kind", "REPAIR_SHOP", "country", "QA");

    @Test
    void aNewPersonBelongsNowhereAndCreatesAnOrganisation() {
        Person ann = person("Ann");
        var me = as(ann).get("/me").expect(200);
        assertEquals("Ann", me.text("name"));
        assertEquals(ann.email(), me.text("email"));
        assertTrue(me.at("organisation").isNull() && me.at("role").isNull());
        assertTrue(me.at("permissions").isEmpty() && me.at("memberships").isEmpty());
        as(ann).get("/fleets").refused(400, "ORGANISATION_REQUIRED");

        UUID shop = as(ann).post("/organisations", SHOP).expect(201).id();
        var owner = as(ann).get("/me").expect(200);
        assertEquals(shop, UUID.fromString(owner.text("organisation.id")));
        assertEquals("OWNER", owner.text("role"));
        assertFalse(owner.at("organisation.demo").asBoolean());
        assertEquals(12, owner.at("permissions").size());
        assertEquals(me.id(), owner.id(), "the same account is always the same person");
    }

    @Test
    void theSameRequestTwiceCreatesOneThing() {
        Person ann = person("Ann");
        String key = UUID.randomUUID().toString();
        var caller = as(ann).with("Idempotency-Key", key);
        UUID first = caller.post("/organisations", SHOP).expect(201).id();
        assertEquals(first, caller.post("/organisations", SHOP).expect(201).id());
        assertEquals(1, as(ann).get("/me").expect(200).at("memberships").size());
        caller.post("/organisations", Map.of("name", "Other", "kind", "OPERATOR", "country", "QA"))
                .refused(409, "IDEMPOTENCY_CONFLICT");
        as(ann).with("Idempotency-Key", null)
                .post("/organisations", SHOP)
                .refused(400, "IDEMPOTENCY_KEY_REQUIRED");
        as(ann).with("Idempotency-Key", "short")
                .post("/organisations", SHOP)
                .refused(400, "BAD_REQUEST");
        // The key belongs to one person: somebody else can use the same characters.
        assertNotEquals(
                first,
                as(person("Bob"))
                        .with("Idempotency-Key", key)
                        .post("/organisations", SHOP)
                        .expect(201)
                        .id());
    }

    @Test
    void wrongInputsAreNamedAllAtOnce() {
        Person ann = person("Ann");
        var no =
                as(ann).post(
                                "/organisations",
                                Map.of("name", " ", "kind", "OPERATOR", "country", "qatar"))
                        .refused(400, "BAD_REQUEST");
        assertEquals(2, no.at("problems").size());
        assertEquals(
                List.of("country", "name"),
                no.at("problems")
                        .valueStream()
                        .map(p -> p.path("field").asString())
                        .sorted()
                        .toList());
        var kind =
                as(ann).post("/organisations", Map.of("name", "A", "kind", "CLUB", "country", "QA"))
                        .refused(400, "BAD_REQUEST");
        assertEquals("kind", kind.text("field"));
        var unknown =
                as(ann).post(
                                "/organisations",
                                Map.of(
                                        "name",
                                        "A",
                                        "kind",
                                        "OPERATOR",
                                        "country",
                                        "QA",
                                        "demo",
                                        true))
                        .refused(400, "BAD_REQUEST");
        assertEquals("demo", unknown.text("field"));
        as(ann).post("/organisations", "{\"name\":").refused(400, "BAD_REQUEST");
    }

    @Test
    void anInvitationWorksOnceAndOnlyForAWeek() {
        Person ann = person("Ann");
        UUID shop = organisation(ann, "Shop");
        Person tess = person("Tess");
        var made =
                as(ann).post("/invitations", Map.of("email", tess.email(), "role", "TECHNICIAN"))
                        .expect(201);
        String link = made.text("link");
        assertTrue(link.startsWith("http://localhost:3206/join/"));
        String secret = link.substring(link.lastIndexOf('/') + 1);
        Duration valid = Duration.between(Instant.now(), Instant.parse(made.text("expiresAt")));
        assertTrue(valid.toHours() > 166 && valid.toHours() <= 168);
        assertEquals(
                0,
                admin.sql(
                                "SELECT count(*) FROM invitation i, answered_request r WHERE i::text LIKE :s OR r.answer::text LIKE :s")
                        .param("s", "%" + secret + "%")
                        .query(Integer.class)
                        .single(),
                "the secret is nowhere in the database");
        var open = as(ann).get("/invitations").expect(200);
        assertEquals(1, open.at("items").size());
        assertTrue(open.at("items.0.link").isMissingNode());

        as(tess).post("/invitations/accept", Map.of("secret", "x".repeat(43)))
                .refused(422, "INVITATION_NOT_VALID");
        assertEquals(
                "Shop",
                as(tess).post("/invitations/accept", Map.of("secret", secret))
                        .expect(200)
                        .text("name"));
        assertEquals("TECHNICIAN", as(tess).get("/me").expect(200).text("role"));
        as(person("Eve"))
                .post("/invitations/accept", Map.of("secret", secret))
                .refused(422, "INVITATION_NOT_VALID");
        assertEquals(0, as(ann).get("/invitations").expect(200).at("items").size());

        var late =
                as(ann).post(
                                "/invitations",
                                Map.of("email", "late@test.invalid", "role", "AUDITOR"))
                        .expect(201);
        admin.sql(
                        "UPDATE invitation SET created_at = created_at - interval '8 days', expires_at = expires_at - interval '8 days' WHERE id = ?")
                .param(late.id())
                .update();
        String old = late.text("link");
        as(person("Late"))
                .post(
                        "/invitations/accept",
                        Map.of("secret", old.substring(old.lastIndexOf('/') + 1)))
                .refused(422, "INVITATION_NOT_VALID");
        assertNotNull(shop);
    }

    @Test
    void invitationsAreNotSentTwiceAndCanBeWithdrawn() {
        Person ann = person("Ann");
        organisation(ann, "Shop");
        var body = Map.of("email", "Sam@test.invalid", "role", "ASSESSOR");
        String key = UUID.randomUUID().toString();
        var first = as(ann).with("Idempotency-Key", key).post("/invitations", body).expect(201);
        var again = as(ann).with("Idempotency-Key", key).post("/invitations", body).expect(201);
        assertEquals(first.id(), again.id());
        assertTrue(again.at("link").isMissingNode(), "AERIS does not know the secret any more");
        as(ann).post("/invitations", Map.of("email", "sam@TEST.invalid", "role", "AUDITOR"))
                .refused(409, "ALREADY_EXISTS");
        as(ann).post("/invitations", Map.of("email", "no address", "role", "AUDITOR"))
                .refused(400, "BAD_REQUEST");
        as(ann).delete("/invitations/" + first.id()).expect(204);
        as(ann).delete("/invitations/" + first.id()).refused(404, "NOT_FOUND");
        String link = first.text("link");
        as(person("Sam"))
                .post(
                        "/invitations/accept",
                        Map.of("secret", link.substring(link.lastIndexOf('/') + 1)))
                .refused(422, "INVITATION_NOT_VALID");
        as(ann).post("/invitations", body).expect(201);
    }

    @Test
    void onePersonInTwoOrganisationsSeesEachOneApart() {
        Person ann = person("Ann");
        UUID one = organisation(ann, "One");
        UUID two = organisation(ann, "Two");
        as(ann).get("/fleets").refused(400, "ORGANISATION_REQUIRED");
        as(ann).in(one).post("/fleets", Map.of("code", "NORTH", "name", "North farm")).expect(201);
        assertEquals(1, as(ann).in(one).get("/fleets").expect(200).at("items").size());
        assertEquals(0, as(ann).in(two).get("/fleets").expect(200).at("items").size());
        var me = as(ann).in(two).get("/me").expect(200);
        assertEquals("Two", me.text("organisation.name"));
        assertEquals(2, me.at("memberships").size());
        assertTrue(as(ann).get("/me").expect(200).at("organisation").isNull());
    }

    @Test
    void aForeignOrANonsenseOrganisationDoesNotExist() {
        Person ann = person("Ann");
        organisation(ann, "Mine");
        UUID other = organisation(person("Bob"), "Other");
        as(ann).in(other).get("/fleets").refused(404, "NOT_FOUND");
        as(ann).in(UUID.randomUUID()).get("/fleets").refused(404, "NOT_FOUND");
        as(ann).with("X-Organisation", "nonsense").get("/fleets").refused(404, "NOT_FOUND");
    }

    @Test
    void withoutAGoodTokenNobodyComesIn() {
        as(null).get("/me").refused(401, "SIGN_IN_REQUIRED");
        assertEquals(
                "Bearer",
                as(null).get("/me")
                        .answer()
                        .raw()
                        .headers()
                        .firstValue("WWW-Authenticate")
                        .orElseThrow());
        Person ann = person("Ann");
        organisation(ann, "Mine");
        admin.sql("UPDATE person SET status = 'DISABLED' WHERE subject = ?")
                .param(ann.subject())
                .update();
        as(ann).get("/me").refused(401, "SIGN_IN_REQUIRED");
    }

    @Test
    void aTokenThatIsWrongInOneThingOpensNothing() {
        Person ann = person("Ann");
        UUID mine = organisation(ann, "Mine");
        Date soon = Date.from(Instant.now().plusSeconds(120));
        Date before = Date.from(Instant.now().minusSeconds(120));
        Map<String, Object> noEnd = new HashMap<>();
        noEnd.put("exp", null);
        for (Map<String, Object> wrong :
                List.of(
                        Map.<String, Object>of("iss", SignInService.ISSUER + "/other"),
                        Map.<String, Object>of("aud", List.of("another program")),
                        Map.<String, Object>of("exp", before),
                        Map.<String, Object>of("nbf", soon),
                        Map.<String, Object>of("sub", " "),
                        noEnd)) {
            Map<String, Object> claims = new HashMap<>(Map.of("sub", ann.subject()));
            claims.putAll(wrong);
            bearing(SignInService.token(claims)).get("/me").refused(401, "SIGN_IN_REQUIRED");
        }
        String[] good = ann.token().split("\\.");
        byte[] signature = Base64.getUrlDecoder().decode(good[2]);
        signature[0] ^= 1;
        var plain = Base64.getUrlEncoder().withoutPadding();
        String unsigned = plain.encodeToString("{\"alg\":\"none\"}".getBytes());
        for (String forged :
                List.of(
                        "no token at all",
                        good[0] + "." + good[1] + "." + plain.encodeToString(signature),
                        unsigned + "." + good[1] + "."))
            bearing(forged).get("/me").refused(401, "SIGN_IN_REQUIRED");
        // What a token says about rights counts for nothing: they stand in the organisation.
        Person boaster = person("Boaster");
        bearing(
                        SignInService.token(
                                Map.of(
                                        "sub",
                                        boaster.subject(),
                                        "aeris_role",
                                        "OWNER",
                                        "roles",
                                        List.of("OWNER", "admin"))))
                .in(mine)
                .get("/drones")
                .refused(404, "NOT_FOUND");
    }

    @Test
    void nameAndMailFollowTheSignInService() {
        Person before = person("Ann");
        UUID id = as(before).get("/me").expect(200).id();
        Person after = new Person(before.subject(), "Ann Miller");
        var me = as(after).get("/me").expect(200);
        assertEquals(id, me.id());
        assertEquals("Ann Miller", me.text("name"));
        assertTrue(SignInService.token(before.subject(), "Ann", "a@test.invalid").length() < 2500);
    }

    @Test
    void anOwnerChangesRolesAndEndsAccessAtOnce() {
        Person ann = person("Ann");
        organisation(ann, "Shop");
        Person tom = member(as(ann), "Tom", "TECHNICIAN");
        var people = as(ann).get("/members").expect(200);
        assertEquals(2, people.at("items").size());
        UUID member = UUID.fromString(people.text("items.1.id"));
        assertEquals("Tom", people.text("items.1.person.name"));

        as(tom).post("/fleets", Map.of("code", "X", "name", "X"))
                .refused(403, "PERMISSION_MISSING");
        UUID now =
                as(ann).patch("/members/" + member, Map.of("role", "FLEET_MANAGER"))
                        .expect(200)
                        .id();
        assertNotEquals(member, now, "a new role is a new row");
        as(tom).post("/fleets", Map.of("code", "X", "name", "X")).expect(201);
        as(ann).patch("/members/" + member, Map.of("role", "AUDITOR")).refused(404, "NOT_FOUND");
        assertEquals(
                2,
                admin.sql(
                                "SELECT count(*) FROM membership m JOIN person p ON p.id = m.person_id WHERE p.subject = ?")
                        .param(tom.subject())
                        .query(Integer.class)
                        .single(),
                "the old role stays readable");

        as(tom).get("/invitations").refused(403, "PERMISSION_MISSING");
        as(ann).delete("/members/" + now).expect(204);
        as(tom).get("/fleets").refused(400, "ORGANISATION_REQUIRED");
        assertTrue(as(tom).get("/me").expect(200).at("memberships").isEmpty());
    }

    @Test
    void theLastOwnerCannotLeaveOrStepDown() {
        Person ann = person("Ann");
        organisation(ann, "Shop");
        String me = as(ann).get("/members").expect(200).text("items.0.id");
        as(ann).delete("/members/" + me).refused(409, "LAST_OWNER");
        as(ann).patch("/members/" + me, Map.of("role", "AUDITOR")).refused(409, "LAST_OWNER");
        Person zoe = member(as(ann), "Zoe", "OWNER");
        assertEquals(
                "AUDITOR",
                as(ann).patch("/members/" + me, Map.of("role", "AUDITOR"))
                        .expect(200)
                        .text("role"));
        as(ann).get("/invitations").refused(403, "PERMISSION_MISSING");
        assertEquals("OWNER", as(zoe).get("/me").expect(200).text("role"));
    }

    @Test
    void aPersonCanBeLimitedToFleetsOfTheOwnOrganisation() {
        Person ann = person("Ann");
        organisation(ann, "Farm");
        UUID north =
                as(ann).post("/fleets", Map.of("code", "NORTH", "name", "North")).expect(201).id();
        as(ann).post("/fleets", Map.of("code", "NORTH", "name", "Again"))
                .refused(409, "ALREADY_EXISTS");
        as(ann).post("/fleets", Map.of("code", "north", "name", "Small"))
                .refused(400, "BAD_REQUEST");
        assertEquals(
                "Far north",
                as(ann).patch("/fleets/" + north, Map.of("name", "Far north"))
                        .expect(200)
                        .text("name"));
        Person bob = person("Bob");
        organisation(bob, "Other");
        UUID foreign =
                as(bob).post("/fleets", Map.of("code", "SOUTH", "name", "South")).expect(201).id();
        as(ann).patch("/fleets/" + foreign, Map.of("name", "Mine")).refused(404, "NOT_FOUND");

        member(as(ann), "Tom", "TECHNICIAN");
        String tom = as(ann).get("/members").expect(200).text("items.1.id");
        var limited =
                as(ann).patch("/members/" + tom, Map.of("fleets", List.of(north))).expect(200);
        assertEquals(north.toString(), limited.text("fleets.0"));
        as(ann).patch("/members/" + tom, Map.of("fleets", List.of())).refused(404, "NOT_FOUND");
        tom = limited.text("id");
        assertEquals(
                tom,
                as(ann).patch("/members/" + tom, Map.of("fleets", List.of(north)))
                        .expect(200)
                        .text("id"),
                "nothing is different, so nothing is new");
        as(ann).patch("/members/" + tom, Map.of("fleets", List.of(foreign)))
                .refused(422, "FLEET_OF_OTHER_ORGANISATION");
        assertEquals(
                1,
                as(ann).get("/members").expect(200).at("items.1.fleets").size(),
                "nothing was half changed");
        var both =
                as(ann).patch("/members/" + tom, Map.of("role", "ASSESSOR", "fleets", List.of()))
                        .expect(200);
        assertEquals("ASSESSOR", both.text("role"));
        assertEquals(0, both.at("fleets").size());
    }

    @Test
    void peopleAreListedPageByPage() {
        Person ann = person("Ann");
        organisation(ann, "Crowd");
        for (String name : List.of("Ben", "Cem", "Dan", "Eli")) member(as(ann), name, "TECHNICIAN");
        var first = as(ann).get("/members?limit=2").expect(200);
        var second = as(ann).get("/members?limit=2&cursor=" + first.text("next")).expect(200);
        var third = as(ann).get("/members?limit=2&cursor=" + second.text("next")).expect(200);
        assertEquals("Cem", second.text("items.0.person.name"));
        assertEquals(1, third.at("items").size());
        assertTrue(third.at("next").isNull());
        as(ann).get("/members?limit=201").refused(400, "BAD_REQUEST");
        as(ann).get("/members?cursor=nonsense").refused(400, "BAD_REQUEST");
        assertEquals(
                "Crowd 2",
                as(ann).patch("/organisation", Map.of("name", "Crowd 2")).expect(200).text("name"));
    }

    @Test
    void unknownAddressesHaveTheSameErrorFormat() {
        Person ann = person("Ann");
        var call = as(ann).get("/nothing-here");
        assertEquals(404, call.answer().status());
        assertEquals("NOT_FOUND", call.answer().text("code"));
        assertNotNull(call.answer().text("requestId"));
        var own = as(ann).with("X-Request-Id", "from-the-website-1").get("/me").expect(200);
        assertEquals(
                "from-the-website-1", own.raw().headers().firstValue("X-Request-Id").orElseThrow());
    }
}
