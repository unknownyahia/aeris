package aeris.evidence;

import static org.junit.jupiter.api.Assertions.*;

import aeris.operations.application.NightJob;
import aeris.operations.application.WaitingFiles;
import aeris.testing.ApiTest;
import aeris.testing.Pictures;
import aeris.testing.ScannerStandIn;
import aeris.testing.Workshop;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.net.Socket;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import tools.jackson.databind.JsonNode;

/** Photos and reports next to a test: what comes in, who opens it, and what happens to it later. */
class FileApiTest extends ApiTest {
    private static final Path STORE = Path.of("target/files");
    @Autowired private WaitingFiles waiting;
    @Autowired private List<NightJob> nightJobs;
    @Autowired private MeterRegistry numbers;
    private Person owner;
    private UUID organisation;
    private Workshop workshop;
    private UUID model;
    private UUID battery;

    @BeforeEach
    void anOrganisationWithOneBattery() {
        owner = person("Olga");
        organisation = organisation(owner, "File makers");
        workshop = new Workshop(admin);
        model = workshop.model();
        battery = workshop.part(organisation, model);
    }

    @AfterEach
    void theScannerIsBack() {
        SCANNER.away = false;
    }

    /** Never the same twice, so every test has its own file. */
    private static byte[] pdf(String inside) {
        return ("%PDF-1.7\n% " + UUID.randomUUID() + "\n" + inside)
                .getBytes(StandardCharsets.UTF_8);
    }

    private Answer upload(Person who, String name, byte[] content) {
        return as(who).upload(name, content).expect(201);
    }

    private Call inspection(Person who, UUID part, String... files) {
        return as(who).post(
                        "/parts/" + part + "/evidence",
                        Map.of(
                                "kind", "INSPECTION",
                                "place", "ON_SHELF",
                                "observedAt", Instant.now().minusSeconds(5).toString(),
                                "values", List.of(),
                                "fileIds", List.of(files)));
    }

    private static String header(HttpResponse<?> answer, String name) {
        return answer.headers().firstValue(name).orElse("");
    }

    private UUID key(String file) {
        return admin.sql("SELECT storage_key FROM stored_file WHERE id = ?::uuid")
                .param(file)
                .query(UUID.class)
                .single();
    }

    private static Path place(UUID key) {
        return STORE.resolve(key.toString().substring(0, 2)).resolve(key.toString());
    }

    @Test
    void aProgramThatCallsItselfAPhotoIsRefused() {
        byte[] program =
                "MZ\u0090\0\3\0\0\0This program cannot be run in DOS mode"
                        .getBytes(StandardCharsets.ISO_8859_1);
        Answer no = as(owner).upload("photo.jpg", program).refused(422, "FILE_TYPE_NOT_ALLOWED");
        assertEquals("file", no.text("field"));
        as(owner)
                .upload("page.csv", "<html>1,2</html>".getBytes())
                .refused(422, "FILE_TYPE_NOT_ALLOWED");
        as(owner).upload("nothing.pdf", new byte[0]).refused(422, "FILE_TYPE_NOT_ALLOWED");
        as(owner)
                .upload("broken.jpg", new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 1, 2})
                .refused(422, "FILE_TYPE_NOT_ALLOWED");
    }

    @Test
    void aReportIsSavedUnderItsNameAndNeverRuns() {
        byte[] report = pdf("report");
        Answer file = upload(owner, "تقرير \"BAT\".pdf", report);
        assertEquals("application/pdf", file.text("mediaType"));
        assertEquals(report.length, file.at("sizeBytes").asInt());
        assertEquals("CLEAN", file.text("state"));
        assertEquals("تقرير BAT.pdf", file.text("name"));
        assertEquals(file.body(), as(owner).get("/files/" + file.id()).expect(200).body());

        as(owner).get("/files/" + file.id() + "/content").expect(200);
        HttpResponse<byte[]> opened = as(owner).download("/files/" + file.id() + "/content");
        assertArrayEquals(report, opened.body());
        assertEquals("application/pdf", header(opened, "Content-Type"));
        assertEquals("nosniff", header(opened, "X-Content-Type-Options"));
        assertEquals("no-store", header(opened, "Cache-Control"));
        assertTrue(header(opened, "Content-Security-Policy").startsWith("default-src 'none'"));
        assertTrue(header(opened, "Content-Disposition").startsWith("attachment;"));
        assertTrue(header(opened, "Content-Disposition").contains("filename*=UTF-8''%D8%AA"));
        as(owner).get("/files/" + file.id() + "/content?size=SMALL").refused(400, "BAD_REQUEST");
    }

    @Test
    void aPhotoThatGoesInWithAPlaceComesOutWithoutOne() {
        byte[] photo = Pictures.withExif(Pictures.jpeg(1200, 800), 6, true);
        Answer file = upload(owner, "IMG_0001.JPG", photo);
        assertEquals("IMG_0001.jpg", file.text("name"));
        HttpResponse<byte[]> full = as(owner).download("/files/" + file.id() + "/content");
        HttpResponse<byte[]> small =
                as(owner).download("/files/" + file.id() + "/content?size=SMALL");
        for (var one : List.of(full, small)) {
            assertEquals("image/jpeg", header(one, "Content-Type"));
            assertTrue(header(one, "Content-Disposition").startsWith("inline;"));
            String inside = new String(one.body(), StandardCharsets.ISO_8859_1);
            assertFalse(inside.contains("Exif") || inside.contains("Secret Camera"));
        }
        assertTrue(small.body().length < full.body().length);
        assertEquals(
                full.body().length, file.at("sizeBytes").asInt(), "the size of what AERIS keeps");
    }

    @Test
    void theVirusThatEveryScannerKnowsEndsAsBlocked() {
        Answer file = upload(owner, "report.pdf", pdf(ScannerStandIn.EICAR));
        assertEquals("BLOCKED", file.text("state"));
        assertFalse(Files.exists(place(key(file.text("id")))), "nothing of it was kept");
        as(owner).get("/files/" + file.id() + "/content").refused(409, "FILE_BLOCKED");
        inspection(owner, battery, file.text("id")).refused(404, "NOT_FOUND");
    }

    @Test
    void withoutAScannerAFileWaitsAndOnlyItsUploaderOpensIt() {
        Person technician = member(as(owner), "Tariq", "TECHNICIAN");
        SCANNER.away = true;
        String good = upload(technician, "good.pdf", pdf("fine")).text("id");
        String bad = upload(technician, "bad.pdf", pdf(ScannerStandIn.EICAR)).text("id");
        assertEquals("WAITING", as(technician).get("/files/" + good).expect(200).text("state"));
        inspection(technician, battery, good, bad).expect(201);
        assertEquals(200, as(technician).download("/files/" + good + "/content").statusCode());
        as(owner).get("/files/" + good + "/content").refused(409, "FILE_NOT_CHECKED_YET");
        waiting.check();
        as(owner).get("/files/" + good + "/content").refused(409, "FILE_NOT_CHECKED_YET");

        SCANNER.away = false;
        waiting.check();
        assertEquals(200, as(owner).download("/files/" + good + "/content").statusCode());
        as(technician).get("/files/" + bad + "/content").refused(409, "FILE_BLOCKED");
        assertFalse(Files.exists(place(key(bad))));
        JsonNode files =
                as(owner).get("/parts/" + battery + "/evidence").expect(200).at("items.0.files");
        assertEquals(
                List.of("CLEAN", "BLOCKED"),
                files.valueStream().map(f -> f.path("state").asString()).toList());
        assertEquals(
                technician.name(),
                admin.sql(
                                "SELECT p.display_name FROM work_item w JOIN person p ON p.id = w.assigned_to WHERE w.kind = 'FILE_BLOCKED' AND w.component_instance_id = ? AND w.status = 'OPEN'")
                        .param(battery)
                        .query(String.class)
                        .single());
    }

    /** Even somebody who knows the exact address. */
    @Test
    void onlyWhoSeesTheBatteryOpensItsReport() {
        String report = upload(owner, "report.pdf", pdf("secret")).text("id");
        inspection(owner, battery, report).expect(201);
        String content = "/files/" + report + "/content";
        Person stranger = person("Stranger");
        UUID shop = organisation(stranger, "Next door");
        as(stranger).get("/files/" + report).refused(404, "NOT_FOUND");
        as(stranger).get(content).refused(404, "NOT_FOUND");

        workshop.share(battery, organisation, shop, false);
        assertEquals(200, as(stranger).download(content).statusCode(), "a shop with a permission");
        admin.sql(
                        "UPDATE access_grant SET revoked_at = now(), revoked_by = granted_by WHERE component_instance_id = ?")
                .param(battery)
                .update();
        as(stranger).get(content).refused(404, "NOT_FOUND");

        // A technician of one fleet does not see a battery in a drone of another one.
        Person technician = member(as(owner), "Tess", "TECHNICIAN");
        assertEquals(200, as(technician).download(content).statusCode(), "a loose battery");
        UUID north =
                as(owner)
                        .post("/fleets", Map.of("code", "NORTH", "name", "North"))
                        .expect(201)
                        .id();
        admin.sql(
                        "INSERT INTO membership_fleet (membership_id, fleet_id) SELECT m.id, ? FROM membership m JOIN person p ON p.id = m.person_id WHERE p.subject = ?")
                .params(north, technician.subject())
                .update();
        workshop.install(battery, workshop.drone(organisation), Instant.now().minusSeconds(60));
        as(technician).get(content).refused(404, "NOT_FOUND");
        assertEquals(200, as(owner).download(content).statusCode());
    }

    @Test
    void nobodySeesWhatSomebodyElseHasJustUploaded() {
        Person colleague = member(as(owner), "Carla", "ASSESSOR");
        String file = upload(owner, "draft.pdf", pdf("draft")).text("id");
        as(colleague).get("/files/" + file).refused(404, "NOT_FOUND");
        inspection(colleague, battery, file).refused(404, "NOT_FOUND");
    }

    @Test
    void theSameFileTwiceIsStoredOncePerOrganisation() {
        byte[] report = pdf("same");
        UUID first = upload(owner, "report.pdf", report).id();
        assertEquals(first, upload(owner, "copy of report.pdf", report).id());
        Person other = person("Other");
        organisation(other, "Somebody else");
        assertNotEquals(first, upload(other, "report.pdf", report).id());
        byte[] photo = Pictures.jpeg(301, 200);
        assertEquals(upload(owner, "a.jpg", photo).id(), upload(owner, "b.jpg", photo).id());
    }

    @Test
    void whatIsTooLargeOrTooMuchIsRefused() {
        byte[] large = java.util.Arrays.copyOf(pdf("large"), 25 * 1024 * 1024 + 1);
        as(owner).upload("large.pdf", large).refused(413, "FILE_TOO_LARGE");
        assertEquals(
                25 * 1024 * 1024,
                upload(owner, "just fits.pdf", java.util.Arrays.copyOf(large, large.length - 1))
                        .at("sizeBytes")
                        .asInt());
        as(owner)
                .with("X-File-Name", null)
                .post("/files", "%PDF-1.7 x".getBytes())
                .refused(400, "BAD_REQUEST");
        as(owner)
                .with("X-File-Name", "a%ZZ")
                .post("/files", "%PDF-1.7 x".getBytes())
                .refused(400, "BAD_REQUEST");
        admin.sql(
                        """
                        INSERT INTO stored_file (id, organisation_id, sha256, size_bytes, media_type, original_name, storage_key, uploaded_by, keep_until)
                        SELECT gen_random_uuid(), ?, repeat('0', 64), 1, 'text/csv', 'x.csv', gen_random_uuid(), m.person_id, current_date FROM membership m, generate_series(1, 200) WHERE m.organisation_id = ?
                        """)
                .params(organisation, organisation)
                .update();
        as(owner).upload("one more.pdf", pdf("more")).refused(429, "TOO_MANY_REQUESTS");
    }

    @Test
    void slowPhotosHoldUpNobody() throws Exception {
        List<Socket> slow = new ArrayList<>();
        try {
            for (int i = 0; i < 12; i++)
                slow.add(as(owner).beginUpload("slow.jpg", 4 * 1024 * 1024));
            Thread.sleep(500); // until all of them are on their way
            long began = System.nanoTime();
            upload(owner, "fast.jpg", Pictures.jpeg(302, 200));
            assertTrue(Duration.ofNanos(System.nanoTime() - began).toSeconds() < 5);
        } finally {
            for (Socket line : slow) line.close();
        }
    }

    private long answered(String outcome) {
        return numbers.find("http.server.requests").tag("outcome", outcome).timers().stream()
                .mapToLong(Timer::count)
                .sum();
    }

    /** Otherwise a workshop with a weak signal would send an alert every day. */
    @Test
    void aLineThatBreaksIsNoMistakeOfAeris() throws Exception {
        long refused = answered("CLIENT_ERROR");
        long failed = answered("SERVER_ERROR");
        as(owner).beginUpload("lost.jpg", 1_000_000).close();
        for (int i = 0; i < 100 && answered("CLIENT_ERROR") == refused; i++) Thread.sleep(50);
        assertEquals(refused + 1, answered("CLIENT_ERROR"));
        assertEquals(failed, answered("SERVER_ERROR"));
    }

    @Test
    void aFormAroundTheFileIsNotUnderstood() {
        as(owner)
                .with("X-File-Name", "a.pdf")
                .with("Content-Type", "multipart/form-data; boundary=x")
                .post("/files", "--x\r\n\r\n%PDF-1.7\r\n--x--".getBytes())
                .refused(400, "BAD_REQUEST");
    }

    @Test
    void anAuditorReadsFilesAndBringsNone() {
        Person auditor = member(as(owner), "Aida", "AUDITOR");
        as(auditor).upload("a.pdf", pdf("x")).refused(403, "PERMISSION_MISSING");
        String report = upload(owner, "report.pdf", pdf("x")).text("id");
        inspection(owner, battery, report).expect(201);
        assertEquals(200, as(auditor).download("/files/" + report + "/content").statusCode());
    }

    /** The fingerprint of a file is part of the sealed history, so a changed one is no proof any more. */
    @Test
    void aFileThatWasChangedOutsideIsNotShownAndTheNightFindsIt() throws Exception {
        String report = upload(owner, "report.pdf", pdf("83%")).text("id");
        inspection(owner, battery, report).expect(201);
        Files.write(place(key(report)), pdf("99%"));
        as(owner).get("/files/" + report + "/content").refused(409, "FILE_CHANGED");
        NightJob job =
                nightJobs.stream().filter(j -> j.name().equals("files")).findFirst().orElseThrow();
        assertTrue(job.work(LocalDate.now(), null).matches(".* [1-9]\\d* with a problem"));
        assertEquals(
                1,
                admin.sql(
                                "SELECT count(*) FROM history_alarm WHERE asset_id = ? AND problem = 'a file is missing or was changed'")
                        .param(battery)
                        .query(Integer.class)
                        .single());
        Files.delete(place(key(report)));
        as(owner).get("/files/" + report + "/content").refused(409, "FILE_CHANGED");
        admin.sql("DELETE FROM history_alarm WHERE asset_id = ?").param(battery).update();
    }

    @Test
    void filesThatBelongToNothingGoAfterAWeek() {
        String loose = upload(owner, "loose.pdf", pdf("loose")).text("id");
        String kept = upload(owner, "kept.pdf", pdf("kept")).text("id");
        String fresh = upload(owner, "fresh.pdf", pdf("fresh")).text("id");
        inspection(owner, battery, kept).expect(201);
        admin.sql(
                        "UPDATE stored_file SET uploaded_at = now() - interval '8 days' WHERE id = ANY (ARRAY[?, ?]::uuid[])")
                .params(loose, kept)
                .update();
        NightJob job =
                nightJobs.stream().filter(j -> j.name().equals("files")).findFirst().orElseThrow();
        assertTrue(job.work(LocalDate.now(), LocalDate.now()).matches("[1-9]\\d* removed, .*"));
        as(owner).get("/files/" + loose).refused(404, "NOT_FOUND");
        assertFalse(Files.exists(place(key(loose))));
        assertEquals(200, as(owner).download("/files/" + kept + "/content").statusCode());
        assertEquals(200, as(owner).download("/files/" + fresh + "/content").statusCode());
        inspection(owner, battery, loose).refused(404, "NOT_FOUND");
    }

    @Test
    void documentsOfAModelOpenForThoseWhomTheLawNames() {
        UUID ours =
                as(owner)
                        .post(
                                "/part-types",
                                Map.of(
                                        "code",
                                        "M-" + UUID.randomUUID(),
                                        "name",
                                        "Our model",
                                        "category",
                                        "BATTERY",
                                        "maker",
                                        "Halden"))
                        .expect(201)
                        .id();
        UUID here = workshop.part(organisation, ours);
        String documents = "/part-types/" + ours + "/documents";
        String declaration = upload(owner, "declaration.pdf", pdf("declaration")).text("id");
        String dismantling = upload(owner, "dismantling.pdf", pdf("dismantling")).text("id");
        String report = upload(owner, "UN38.3.pdf", pdf("report")).text("id");
        assertEquals(
                "PUBLIC",
                as(owner)
                        .post(
                                documents,
                                Map.of("fileId", declaration, "kind", "DECLARATION_OF_CONFORMITY"))
                        .expect(201)
                        .text("access"));
        assertEquals(
                "LEGITIMATE_INTEREST",
                as(owner)
                        .post(documents, Map.of("fileId", dismantling, "kind", "DISMANTLING"))
                        .expect(201)
                        .text("access"));
        assertEquals(
                "AUTHORITY",
                as(owner)
                        .post(documents, Map.of("fileId", report, "kind", "TEST_REPORT"))
                        .expect(201)
                        .text("access"));
        as(owner)
                .post(documents, Map.of("fileId", report, "kind", "OTHER"))
                .refused(409, "ALREADY_EXISTS");

        Person guest = person("Guest");
        UUID shop = organisation(guest, "Shop");
        as(guest).get(documents).refused(404, "NOT_FOUND");
        workshop.share(here, organisation, shop, true);
        assertEquals(2, as(guest).get(documents).expect(200).at("items").size());
        assertEquals(200, as(guest).download("/files/" + dismantling + "/content").statusCode());
        as(guest).get("/files/" + report + "/content").refused(404, "NOT_FOUND");
        String theirs = as(guest).upload("x.pdf", pdf("x")).expect(201).text("id");
        as(guest)
                .post(documents, Map.of("fileId", theirs, "kind", "SAFETY"))
                .refused(403, "PERMISSION_MISSING");
        as(guest).delete(documents + "/" + dismantling).refused(403, "PERMISSION_MISSING");

        as(owner).delete(documents + "/" + dismantling).expect(204);
        as(owner).delete(documents + "/" + dismantling).refused(404, "NOT_FOUND");
        assertEquals(1, as(guest).get(documents).expect(200).at("items").size());
        as(guest).get("/files/" + dismantling + "/content").refused(404, "NOT_FOUND");
        // It was only the wrong kind.
        assertEquals(
                "SAFETY",
                as(owner)
                        .post(documents, Map.of("fileId", dismantling, "kind", "SAFETY"))
                        .expect(201)
                        .text("kind"));
        Person technician = member(as(owner), "Theo", "TECHNICIAN");
        as(technician)
                .post(documents, Map.of("fileId", dismantling, "kind", "SAFETY"))
                .refused(403, "PERMISSION_MISSING");
        as(owner)
                .post(
                        "/part-types/" + model + "/documents",
                        Map.of("fileId", declaration, "kind", "OTHER"))
                .refused(403, "PERMISSION_MISSING");
    }

    /** The page of a model counts what an EU passport needs. A document fills its field, and an empty place shows when it is gone. */
    @Test
    void aDocumentFillsItsFieldOfThePassport() {
        String source = "https://halden.example/hx.pdf";
        UUID ours =
                as(owner)
                        .post(
                                "/part-types",
                                Map.of(
                                        "code",
                                        "P-" + UUID.randomUUID(),
                                        "name",
                                        "With facts",
                                        "category",
                                        "BATTERY",
                                        "maker",
                                        "Halden",
                                        "battery",
                                        Map.of(
                                                "nominalVoltageV",
                                                51.8,
                                                "ratedCapacityAh",
                                                41,
                                                "euBatteryClass",
                                                "LMT",
                                                "sources",
                                                List.of(
                                                        Map.of(
                                                                "field",
                                                                "nominalVoltageV",
                                                                "document",
                                                                "Data sheet",
                                                                "statedAs",
                                                                "51.8 V",
                                                                "url",
                                                                source,
                                                                "readOn",
                                                                "2026-01-05"),
                                                        Map.of(
                                                                "field",
                                                                "ratedCapacityAh",
                                                                "document",
                                                                "Data sheet",
                                                                "statedAs",
                                                                "41 Ah",
                                                                "url",
                                                                source,
                                                                "readOn",
                                                                "2026-01-05")))))
                        .expect(201)
                        .id();
        String missing = "battery.euFields.0.missing";
        assertTrue(
                as(owner)
                        .get("/part-types/" + ours)
                        .expect(200)
                        .at(missing)
                        .toString()
                        .contains("declarationOfConformity"));
        String file = upload(owner, "declaration.pdf", pdf("declaration")).text("id");
        as(owner)
                .post(
                        "/part-types/" + ours + "/documents",
                        Map.of("fileId", file, "kind", "DECLARATION_OF_CONFORMITY"))
                .expect(201);
        assertFalse(
                as(owner)
                        .get("/part-types/" + ours)
                        .expect(200)
                        .at(missing)
                        .toString()
                        .contains("declarationOfConformity"));
        as(owner).delete("/part-types/" + ours + "/documents/" + file).expect(204);
        assertTrue(
                as(owner)
                        .get("/part-types/" + ours)
                        .expect(200)
                        .at(missing)
                        .toString()
                        .contains("declarationOfConformity"));
    }
}
