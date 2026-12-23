package aeris.passport;

import static org.junit.jupiter.api.Assertions.*;

import aeris.testing.ApiTest;
import aeris.testing.Contract;
import aeris.testing.Workshop;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** What a stranger with a phone learns about a battery, and what not. */
class PublicPassportTest extends ApiTest {
    private Person owner;
    private UUID organisation;
    private UUID model;
    private UUID battery;
    private String token;

    @BeforeEach
    void open() {
        owner = person("Olivia Owner");
        organisation = organisation(owner, "Secretive Drones");
        model = new Workshop(admin).model();
        admin.sql("UPDATE component_type SET organisation_id = ? WHERE id = ?")
                .params(organisation, model)
                .update();
        Answer part =
                as(owner)
                        .post(
                                "/parts",
                                Map.of(
                                        "typeId",
                                        model,
                                        "code",
                                        "OWN-CODE-7",
                                        "identifiers",
                                        List.of(
                                                Map.of(
                                                        "scheme",
                                                        "MAKER_SERIAL",
                                                        "value",
                                                        "SECRET-4711-" + UUID.randomUUID())),
                                        "battery",
                                        Map.of(
                                                "manufacturedMonth",
                                                "2025-03",
                                                "manufacturedPlace",
                                                "Atlantis",
                                                "firstUsedOn",
                                                "2025-06-17")))
                        .expect(201);
        battery = part.id();
        token = part.text("labels.0.token");
    }

    private String document(String name, String kind) {
        byte[] pdf = ("%PDF-1.4 " + name + "\n%%EOF").getBytes(StandardCharsets.UTF_8);
        String file = as(owner).upload(name, pdf).expect(201).text("id");
        as(owner)
                .post("/part-types/" + model + "/documents", Map.of("fileId", file, "kind", kind))
                .expect(201);
        return file;
    }

    @Test
    void aStrangerSeesWhatTheMakerSaysAndNothingAboutThisBattery() {
        String declaration = document("declaration.pdf", "DECLARATION_OF_CONFORMITY");
        String dismantling = document("dismantling.pdf", "DISMANTLING");
        String report = document("report.pdf", "TEST_REPORT");
        Answer seen = as(null).get("/public/passports/" + token).expect(200);
        assertEquals("OWN-CODE-7", seen.text("partCode"));
        assertEquals("BATTERY", seen.text("category"));
        assertFalse(seen.at("retired").asBoolean());
        assertEquals(1, seen.at("documents").size());
        assertEquals(declaration, seen.text("documents.0.fileId"));
        assertEquals("DECLARATION_OF_CONFORMITY", seen.text("documents.0.kind"));

        String place = "/public/passports/" + token + "/documents/";
        var file = as(null).download(place + declaration);
        assertEquals(200, file.statusCode());
        assertTrue(new String(file.body(), StandardCharsets.UTF_8).contains("declaration"));
        assertTrue(
                file.headers()
                        .firstValue("Content-Disposition")
                        .orElse("")
                        .startsWith("attachment"));
        for (String closed : List.of(dismantling, report, UUID.randomUUID().toString()))
            assertEquals(404, as(null).download(place + closed).statusCode());
    }

    /** Every public address that there is, also those that somebody adds later. */
    @Test
    void noPublicAddressShowsTheOwnerTheNumberOrADay() {
        document("declaration.pdf", "DECLARATION_OF_CONFORMITY");
        List<String> asked = new ArrayList<>();
        for (String address : Contract.addresses().keySet()) {
            if (!address.contains("/public/")) continue;
            assertTrue(address.startsWith("GET "), "a stranger changes nothing: " + address);
            String path =
                    address.substring(4)
                            .replace("{token}", token)
                            .replaceAll("\\{\\w+}", battery.toString());
            String body = as(null).get(path).answer().raw().body();
            for (String secret :
                    List.of(
                            "Secretive",
                            "Olivia",
                            "4711",
                            "Atlantis",
                            "2025",
                            organisation.toString(),
                            battery.toString(),
                            "health",
                            "retention"))
                assertFalse(body.contains(secret), () -> address + " shows " + secret);
            asked.add(address);
        }
        assertTrue(asked.size() >= 2, "too few addresses were tried: " + asked);
    }

    /** Whoever tries codes does not learn that one was a real label once. */
    @Test
    void anUnknownACancelledAndABrokenLabelGetTheSameAnswer() {
        as(owner).post("/parts/" + battery + "/labels", Map.of("reason", "Lost")).expect(201);
        List<String> answers = new ArrayList<>();
        for (String label :
                List.of(token, "0".repeat(26), "7Q2M9XKD4RTV8NBH", "x", "%27%20OR%201=1", "%00"))
            answers.add(
                    as(null).get("/public/passports/" + label)
                            .answer()
                            .raw()
                            .body()
                            .replaceAll("\"requestId\":\"[^\"]*\"", ""));
        assertTrue(answers.getFirst().contains("NOT_FOUND"), answers.getFirst());
        assertEquals(1, answers.subList(0, 5).stream().distinct().count(), answers.toString());
        assertFalse(answers.getLast().contains("partCode"));
    }

    @Test
    void aBatteryThatIsNoLongerInUseSaysSo() {
        admin.sql(
                        "UPDATE component_instance SET status = 'RETIRED', retired_at = now() WHERE id = ?")
                .param(battery)
                .update();
        assertTrue(
                as(null).get("/public/passports/" + token).expect(200).at("retired").asBoolean());
    }

    /** One door is open for strangers, and every other one asks who they are. */
    @Test
    void everythingElseAsksWhoIsThere() {
        int asked = 0;
        for (String address : Contract.addresses().keySet()) {
            if (address.contains("/public/")) continue;
            String method = address.substring(0, address.indexOf(' '));
            String path =
                    address.substring(method.length() + 1)
                            .replaceAll("\\{\\w+}", UUID.randomUUID().toString());
            var nobody = as(null);
            Answer answer =
                    switch (method) {
                        case "GET" -> nobody.get(path).answer();
                        case "POST" -> nobody.post(path, Map.of()).answer();
                        case "PATCH" -> nobody.patch(path, Map.of()).answer();
                        case "PUT" -> nobody.put(path, Map.of()).answer();
                        default -> nobody.delete(path).answer();
                    };
            assertEquals(401, answer.status(), address);
            asked++;
        }
        assertTrue(asked > 80, "too few addresses were tried: " + asked);
    }
}
