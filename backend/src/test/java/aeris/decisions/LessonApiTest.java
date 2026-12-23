package aeris.decisions;

import static aeris.testing.Workshop.*;
import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Workshop;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;

/** The third time the same slip happens, AERIS asks for its cause. And when it comes back, it says so. */
class LessonApiTest extends ApiTest {
    private static final String POINT = "The decimal point was wrong";
    private Workshop workshop;
    private Person owner;
    private Person sami;
    private UUID organisation;
    private UUID model;
    private UUID bench;

    @BeforeEach
    void aWorkshopWithTwoPeople() {
        workshop = new Workshop(admin);
        owner = person("Owner who learns");
        organisation = organisation(owner, "Learners");
        sami = member(as(owner), "Sami who types", "TECHNICIAN");
        model = workshop.model();
        bench = as(owner).post("/sources", tester()).expect(201).id();
        as(owner)
                .post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .expect(200);
    }

    private static Instant daysAgo(int days) {
        return Instant.now().minus(days, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
    }

    /** Somebody types a wrong value, and puts it right. */
    private void slip(Person who, String reason) {
        UUID battery = workshop.part(organisation, model);
        String wrong =
                as(who).post(
                                "/parts/" + battery + "/evidence",
                                capacityTest(bench, daysAgo(2), 3.84))
                        .expect(201)
                        .text("evidence.id");
        as(who).post(
                        "/evidence/" + wrong + "/corrections",
                        Map.of("reason", reason, "evidence", capacityTest(bench, daysAgo(2), 38.4)))
                .expect(201);
    }

    private List<JsonNode> questions(Person who) {
        return as(who).get("/work-items?kind=SAME_SLIP")
                .expect(200)
                .at("items")
                .valueStream()
                .toList();
    }

    @Test
    void theThirdTimeIsAQuestion() {
        slip(sami, POINT);
        slip(owner, POINT);
        slip(sami, "It was another battery");
        assertEquals(0, questions(owner).size());
        slip(sami, "the decimal point was wrong.");
        assertEquals(1, questions(owner).size());
        JsonNode item = questions(owner).getFirst();
        assertTrue(item.path("part").isNull());
        assertEquals(POINT, item.path("lesson").path("slip").asString());
        assertTrue(item.path("lesson").path("person").isNull(), "it happened to two people");
        assertFalse(item.path("lesson").path("again").asBoolean());
        slip(owner, POINT);
        assertEquals(1, questions(owner).size(), "asked once");

        String id = item.path("lesson").path("id").asString();
        Answer lesson = as(owner).get("/lessons/" + id).expect(200);
        assertEquals(4, lesson.at("tests").size());
        assertTrue(lesson.at("cause").isNull());
        as(owner)
                .patch(
                        "/work-items/" + item.path("id").asString(),
                        Map.of("dismissReason", "Whatever"))
                .refused(400, "BAD_REQUEST");
        as(owner)
                .post("/lessons/" + id + "/answer", Map.of("cause", "x", "change", "y"))
                .refused(400, "BAD_REQUEST");
        Answer answered =
                as(owner)
                        .post(
                                "/lessons/" + id + "/answer",
                                Map.of(
                                        "cause",
                                        "The bench shows mAh in small letters",
                                        "change",
                                        "The bench now shows Ah"))
                        .expect(200);
        assertEquals("Owner who learns", answered.text("answeredBy.name"));
        assertEquals(0, questions(owner).size());
        as(owner)
                .post("/lessons/" + id + "/answer", Map.of("cause", "Another", "change", "Other"))
                .refused(412, "VERSION_CHANGED");
        assertThrows(
                Exception.class,
                () ->
                        admin.sql("UPDATE lesson SET change = 'Nothing' WHERE id = ?::uuid")
                                .param(id)
                                .update(),
                "nobody rewrites what was learned");

        // It comes back. Now one time is enough.
        slip(sami, POINT);
        JsonNode again = questions(owner).getFirst();
        assertTrue(again.path("lesson").path("again").asBoolean());
        Answer second =
                as(owner).get("/lessons/" + again.path("lesson").path("id").asString()).expect(200);
        assertEquals("The bench now shows Ah", second.text("earlier.change"));
        assertEquals(1, second.at("tests").size());
        JsonNode all = as(owner).get("/lessons").expect(200).at("items");
        assertEquals(2, all.size());
        assertTrue(all.get(0).path("answeredAt").isNull(), "the open one first");
    }

    @Test
    void whatIsAboutOnePersonIsForThatPersonAndForWhoCorrects() {
        for (int i = 0; i < 3; i++) slip(sami, POINT);
        assertEquals(
                "Sami who types",
                questions(owner).getFirst().path("lesson").path("person").asString());
        assertTrue(questions(sami).getFirst().path("mine").asBoolean());
        assertEquals(1, as(sami).get("/me").expect(200).at("openWork").asInt());
        String id = questions(sami).getFirst().path("lesson").path("id").asString();
        Person other = member(as(owner), "Another technician", "TECHNICIAN");
        assertEquals(0, questions(other).size(), "nobody is shown around");
        as(other).get("/lessons/" + id).refused(404, "NOT_FOUND");
        assertEquals(0, as(other).get("/lessons").expect(200).at("items").size());
        as(sami).post(
                        "/lessons/" + id + "/answer",
                        Map.of("cause", "I read it off too fast", "change", "I use the cable"))
                .expect(200);
    }

    @Test
    void nobodyElseHearsOfIt() {
        for (int i = 0; i < 3; i++) slip(sami, POINT);
        String id = questions(owner).getFirst().path("lesson").path("id").asString();
        Person stranger = person("Stranger to lessons");
        organisation(stranger, "Elsewhere");
        as(stranger).get("/lessons/" + id).refused(404, "NOT_FOUND");
        as(stranger)
                .post("/lessons/" + id + "/answer", Map.of("cause", "Mine", "change", "Mine"))
                .refused(404, "NOT_FOUND");
    }
}
