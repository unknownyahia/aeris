package aeris.identity;

import static org.junit.jupiter.api.Assertions.*;

import aeris.identity.api.ActorScope;
import aeris.testing.ApiTest;
import aeris.testing.Contract;
import aeris.testing.Workshop;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Two organisations use the same AERIS. Neither may ever see a trace of the other. */
class SeparationTest extends ApiTest {
    @Autowired ActorScope scope;
    @Autowired PlatformTransactionManager transactions;
    @Autowired JdbcClient jdbc;

    /** One organisation with one of everything. `secrets` are the words that must not show up elsewhere. */
    private record World(
            Person owner, UUID organisation, Map<String, String> ids, Set<String> secrets) {}

    private World world(String name) {
        Person owner = person("Owner of " + name);
        UUID organisation = organisation(owner, name);
        String mark = name + "-" + UUID.randomUUID().toString().substring(0, 8);
        UUID fleet =
                as(owner)
                        .post("/fleets", Map.of("code", mark.toUpperCase(), "name", mark))
                        .expect(201)
                        .id();
        UUID invitation =
                as(owner)
                        .post(
                                "/invitations",
                                Map.of("email", mark + "@test.invalid", "role", "AUDITOR"))
                        .expect(201)
                        .id();
        String member = as(owner).get("/members").expect(200).text("items.0.id");
        UUID type =
                as(owner)
                        .post(
                                "/part-types",
                                Map.of(
                                        "code",
                                        mark,
                                        "name",
                                        mark + " battery",
                                        "category",
                                        "BATTERY",
                                        "maker",
                                        mark + " works"))
                        .expect(201)
                        .id();
        UUID drone = UUID.randomUUID();
        UUID part = UUID.randomUUID();
        inside(
                organisation,
                () -> {
                    jdbc.sql(
                                    "INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at, fleet_id) VALUES (?, '0199b3d1-0000-7000-8000-000000000001', ?, ?, 'ACTIVE', 1, now(), ?)")
                            .params(drone, mark + "-DRONE", mark + "-SN", fleet)
                            .update();
                    jdbc.sql(
                                    "INSERT INTO component_instance (id, public_code, component_type_id, serial_number, status, created_at) VALUES (?, ?, ?, ?, 'AVAILABLE', now())")
                            .params(part, mark + "-BATTERY", type, mark + "-BAT-SN")
                            .update();
                });
        Map<String, Object> tester = new HashMap<>(Workshop.tester());
        tester.put("name", mark + " bench");
        UUID source = as(owner).post("/sources", tester).expect(201).id();
        Answer test =
                as(owner)
                        .post(
                                "/parts/" + part + "/evidence",
                                Workshop.capacityTest(source, Instant.now().minusSeconds(60), 34))
                        .expect(201);
        String file =
                as(owner)
                        .upload(mark + ".pdf", ("%PDF-1.7 " + mark).getBytes())
                        .expect(201)
                        .text("id");
        as(owner)
                .post(
                        "/parts/" + part + "/evidence",
                        Map.of(
                                "kind", "INSPECTION",
                                "place", "ON_SHELF",
                                "observedAt", Instant.now().minusSeconds(30).toString(),
                                "values", List.of(),
                                "fileIds", List.of(file)))
                .expect(201);
        Map<String, String> ids =
                new HashMap<>(
                        Map.of(
                                "fleetId", fleet.toString(),
                                "memberId", member,
                                "invitationId", invitation.toString(),
                                "droneId", drone.toString(),
                                "typeId", type.toString(),
                                "partId", part.toString(),
                                "number", mark + "-BAT-SN",
                                "sourceId", source.toString(),
                                "evidenceId", test.text("evidence.id"),
                                "assessmentId", test.text("health.assessmentId")));
        ids.put("fileId", file);
        String decision =
                as(owner)
                        .post(
                                "/parts/" + part + "/decisions",
                                Map.of(
                                        "route",
                                        "REUSE",
                                        "reason",
                                        mark + " needs it on the roof",
                                        "assessmentId",
                                        ids.get("assessmentId"),
                                        "others",
                                        List.of(
                                                Map.of(
                                                        "route",
                                                        "RECYCLE",
                                                        "whyNot",
                                                        mark + " says it is too good"))))
                        .expect(201)
                        .text("id");
        ids.put("decisionId", decision);
        as(owner)
                .post(
                        "/decisions/" + decision + "/opinions",
                        Map.of("opinion", mark + " sees it differently"))
                .expect(201);
        UUID lesson = UUID.randomUUID();
        UUID item = UUID.randomUUID();
        inside(
                organisation,
                () -> {
                    jdbc.sql(
                                    "INSERT INTO lesson (id, organisation_id, source_id, slip, since) VALUES (?, ?, ?, ?, now())")
                            .params(lesson, organisation, source, mark + " slipped again")
                            .update();
                    jdbc.sql(
                                    "INSERT INTO work_item (id, organisation_id, kind, lesson_id) VALUES (?, ?, 'SAME_SLIP', ?)")
                            .params(item, organisation, lesson)
                            .update();
                });
        String table =
                as(owner)
                        .upload(
                                mark + ".csv",
                                "battery,tested_at,resistance_mohm\n%s-BATTERY,%s,21.4\n%s-UNKNOWN,%2$s,21.5\n"
                                        .formatted(mark, Instant.now().minusSeconds(45), mark)
                                        .getBytes())
                        .expect(201)
                        .text("id");
        String load =
                as(owner)
                        .post("/imports", Map.of("fileId", table, "sourceId", source))
                        .expect(201)
                        .text("id");
        as(owner).post("/imports/" + load + "/confirmation", null).expect(200);
        ids.put("importId", load);
        ids.put(
                "token",
                as(owner)
                        .post("/parts/" + part + "/labels", Map.of("reason", mark + " fell off"))
                        .expect(201)
                        .text("token"));
        ids.put(
                "modelId",
                as(owner)
                        .post(
                                "/drone-models",
                                Map.of(
                                        "maker",
                                        mark,
                                        "name",
                                        mark + " Four",
                                        "batteries",
                                        1,
                                        "motors",
                                        4))
                        .expect(201)
                        .text("id"));
        as(owner)
                .seen("\"1\"")
                .patch(
                        "/drones/" + drone,
                        Map.of("serialNumber", mark + "-2", "reason", mark + " was dirty"))
                .expect(200);
        ids.put(
                "identifierId",
                as(owner).get("/parts/" + part).expect(200).text("identifiers.0.id"));
        Person partner = person(mark + " partner");
        UUID shop = organisation(partner, mark + " shop");
        ids.put(
                "grantId",
                as(owner)
                        .post(
                                "/access-grants",
                                Map.of(
                                        "toOrganisationId",
                                        shop,
                                        "partId",
                                        part,
                                        "canAddEvidence",
                                        false,
                                        "canChangeParts",
                                        false,
                                        "purpose",
                                        mark + " looks at it",
                                        "until",
                                        Instant.now().plusSeconds(86_400).toString()))
                        .expect(201)
                        .text("id"));
        ids.put("lessonId", lesson.toString());
        ids.put("workItemId", item.toString());
        Set<String> secrets = new LinkedHashSet<>(ids.values());
        // These are the same for everybody, or belong to nobody, so they are no secret.
        ids.put("slot", "BATTERY_PRIMARY");
        ids.put("protocolId", "CAP-TEST:0.1");
        ids.put("code", "0000000000");
        secrets.add(mark);
        secrets.add(mark.toUpperCase());
        secrets.add(organisation.toString());
        return new World(owner, organisation, ids, secrets);
    }

    private void inside(UUID organisation, Runnable work) {
        scope.asOrganisation(
                organisation,
                () ->
                        new TransactionTemplate(transactions)
                                .executeWithoutResult(status -> work.run()));
    }

    @Test
    void noAddressShowsAnythingOfAnotherOrganisation() {
        World a = world("alpha");
        World b = world("beta");
        List<String> asked = new ArrayList<>();
        for (String address : Contract.addresses().keySet()) {
            if (!address.startsWith("GET ") || address.contains("/public/")) continue;
            String path = address.substring(4);
            for (var id : a.ids().entrySet())
                path = path.replace("{" + id.getKey() + "}", id.getValue());
            assertKnown(path);
            // Even somebody who knows the number learns nothing about a model of somebody else.
            path +=
                    path.endsWith("/numbers")
                            ? "?value=" + a.ids().get("number")
                            : Contract.question(address);
            Answer answer = as(b.owner()).get(path).answer();
            if (answer.text("detail").startsWith("This address does not exist"))
                continue; // not built yet
            asked.add(address);
            for (String secret : a.secrets())
                assertFalse(
                        answer.raw().body().contains(secret), () -> address + " shows " + secret);
            if (address.contains("{")) assertEquals(404, answer.status(), address);
        }
        assertTrue(asked.size() >= 4, () -> "too few addresses were tried: " + asked);
    }

    /** An address with a made-up number is never there, so asking it would prove nothing. */
    private static void assertKnown(String path) {
        assertFalse(path.contains("{"), "give `world` an example for the new part of " + path);
    }

    /** What the owner sees of the own things. It must be the same afterwards. */
    private Map<String, String> everything(World world) {
        Map<String, String> all = new LinkedHashMap<>();
        for (String path :
                List.of(
                        "/drones/{droneId}",
                        "/parts/{partId}",
                        "/drone-models",
                        "/part-types/{typeId}",
                        "/decisions/{decisionId}",
                        "/evidence/{evidenceId}",
                        "/imports/{importId}",
                        "/lessons/{lessonId}",
                        "/work-items/{workItemId}",
                        "/drones/{droneId}/history",
                        "/parts/{partId}/history",
                        "/access-grants",
                        "/members",
                        "/fleets",
                        "/sources")) {
            String address = path;
            for (var id : world.ids().entrySet())
                address = address.replace("{" + id.getKey() + "}", id.getValue());
            all.put(path, as(world.owner()).get(address).expect(200).raw().body());
        }
        return all;
    }

    /** With a body that somebody could really send. The answer tells nothing, and nothing happens. */
    @Test
    void noAddressChangesAnythingOfAnotherOrganisation() {
        World a = world("omega");
        World b = world("sigma");
        Map<String, String> before = everything(a);
        int asked = 0;
        for (String address : Contract.addresses().keySet()) {
            String method = address.substring(0, address.indexOf(' '));
            if (method.equals("GET") || !address.contains("{") || address.contains("/public/"))
                continue;
            if (address.contains("{protocolId}")) continue; // everybody may trust it for themselves
            String path = address.substring(method.length() + 1);
            for (var id : a.ids().entrySet())
                path = path.replace("{" + id.getKey() + "}", id.getValue());
            assertKnown(path);
            Object body = Contract.smallestBody(address).orElse(null);
            var caller = as(b.owner()).seen("\"1\"");
            Call call =
                    switch (method) {
                        case "POST" -> caller.post(path, body);
                        case "PATCH" -> caller.patch(path, body);
                        case "PUT" -> caller.put(path, body);
                        default -> caller.delete(path);
                    };
            Answer answer = call.answer();
            assertTrue(
                    Set.of(400, 404, 409, 422).contains(answer.status()),
                    () -> address + " answered " + answer.status());
            for (String secret : a.secrets())
                assertFalse(
                        answer.raw().body().contains(secret), () -> address + " shows " + secret);
            asked++;
        }
        assertTrue(asked >= 15, "too few addresses were tried");
        assertEquals(before, everything(a), "nothing has happened");
    }

    @Test
    void backgroundJobsWorkForOneOrganisationAtATime() {
        World a = world("gamma");
        World b = world("delta");
        for (World world : List.of(a, b)) {
            UUID drone = UUID.fromString(world.ids().get("droneId"));
            List<UUID> seen =
                    scope.asOwnerOf(
                            drone,
                            () ->
                                    new TransactionTemplate(transactions)
                                            .execute(status ->
                                                    jdbc.sql("SELECT id FROM drone")
                                                            .query(UUID.class)
                                                            .list()));
            assertEquals(List.of(drone), seen);
        }
        List<UUID> nothing =
                scope.asOwnerOf(
                        UUID.randomUUID(),
                        () ->
                                new TransactionTemplate(transactions)
                                        .execute(status ->
                                                jdbc.sql("SELECT id FROM drone")
                                                        .query(UUID.class)
                                                        .list()));
        assertEquals(List.of(), nothing, "a drone that nobody owns opens nothing");
    }

    @Test
    void theActorCannotChangeInsideATransaction() {
        assertThrows(
                IllegalStateException.class,
                () ->
                        new TransactionTemplate(transactions)
                                .executeWithoutResult(status ->
                                        scope.asOrganisation(UUID.randomUUID(), () -> {})));
    }

    @Test
    void theBackendSignsInAsAUserWithoutSpecialRights() {
        var user =
                admin.sql(
                                "SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = 'aeris_app'")
                        .query()
                        .singleRow();
        assertEquals(Set.of(false), Set.copyOf(user.values()));
        assertEquals(
                0,
                admin.sql(
                                "SELECT count(*) FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner WHERE r.rolname = 'aeris_app'")
                        .query(Integer.class)
                        .single(),
                "it owns no table");
        // Every table with the name of an organisation, a drone or a part in it has row rules.
        assertEquals(
                List.of(),
                admin.sql(
                                """
                                SELECT DISTINCT c.relname FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
                                 WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND NOT c.relrowsecurity
                                   AND a.attname IN ('organisation_id', 'drone_id', 'component_instance_id', 'person_id')
                                 ORDER BY 1
                                """)
                        .query(String.class)
                        .list());
    }

    @Test
    void aThousandDronesFitIntoOneShortToken() {
        Person owner = person("Big fleet");
        UUID organisation = organisation(owner, "Big fleet");
        inside(
                organisation,
                () ->
                        jdbc.sql(
                                        "INSERT INTO drone (id, product_model_id, public_code, serial_number, status, lifecycle_version, created_at) SELECT gen_random_uuid(), '0199b3d1-0000-7000-8000-000000000001', 'BIG-' || n || :tail, 'BIG-SN-' || n || :tail, 'ACTIVE', 1, now() FROM generate_series(1, 1000) n")
                                .param("tail", "-" + organisation.toString().substring(24))
                                .update());
        assertTrue(owner.token().length() < 2500);
        inside(
                organisation,
                () ->
                        assertEquals(
                                1000,
                                jdbc.sql("SELECT count(*) FROM drone")
                                        .query(Integer.class)
                                        .single()));
        as(owner).get("/me").expect(200);
    }
}
