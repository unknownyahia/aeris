package aeris.demo;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import aeris.decisions.application.DecisionService;
import aeris.decisions.application.WorkRounds;
import aeris.drones.application.DroneModelService;
import aeris.evidence.api.Import;
import aeris.evidence.api.Import.Reading;
import aeris.evidence.api.ProtocolName;
import aeris.evidence.application.EvidenceReader;
import aeris.evidence.application.FileService;
import aeris.evidence.application.ImportService;
import aeris.evidence.application.ImportService.NewImport;
import aeris.evidence.application.SourceService;
import aeris.identity.application.IdentityService;
import aeris.parts.api.RatedCapacityChanged;
import aeris.parts.application.LabelService;
import aeris.passport.application.PublicPassports;
import aeris.shared.TestDatabase;
import aeris.testing.Contract;
import aeris.testing.Questions;
import aeris.views.application.DroneViews;
import aeris.views.application.HistoryViews;
import aeris.views.application.PartViews;
import aeris.views.application.WorkViews;
import aeris.views.application.WorkViews.Status;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.context.WebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The largest customer we can imagine today: 1,000 drones, 1,500 batteries, 15,000 tests. With the fifty batteries of the
 * demo everything is fast, also a question that looks at every battery for every battery.
 */
@SpringBootTest
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class LargeFleetTest {
    /** Three times what the slowest page needs here. With a second, as before, AERIS got ten times slower and no test said so. */
    private static final long MOST = 300;

    /** Once an hour, for everything. */
    private static final long ROUND = 20_000;

    /** What a person waits for with a bar on the screen, once in a long while. */
    private static final long FILE = 30_000;

    @Autowired private JdbcClient admin;
    @Autowired private JdbcTemplate plain;
    @Autowired private PartViews parts;
    @Autowired private DroneViews drones;
    @Autowired private DroneModelService kinds;
    @Autowired private HistoryViews histories;
    @Autowired private EvidenceReader tests;
    @Autowired private SourceService sources;
    @Autowired private IdentityService organisation;
    @Autowired private WorkViews work;
    @Autowired private WorkRounds rounds;
    @Autowired private DecisionService decisions;
    @Autowired private FileService files;
    @Autowired private ImportService imports;
    @Autowired private LabelService labels;
    @Autowired private PublicPassports passports;
    @Autowired private TransactionTemplate transaction;
    @Autowired private ApplicationEventPublisher events;
    @Autowired private WebApplicationContext context;

    @DynamicPropertySource
    static void ownDatabase(DynamicPropertyRegistry registry) {
        String address = TestDatabase.fresh("aeris_test_large");
        registry.add("spring.datasource.url", () -> address);
    }

    @BeforeAll
    void aLargeFleet() throws IOException {
        plain.execute(Files.readString(Path.of("../tools/lib/large-fleet.sql")));
        // The database counts its rows once a minute, and chooses its ways by that. After a large
        // file, its numbers are old
        // for a while. Here they stay old, so nothing is fast only because of good luck.
        admin.sql(
                        "SELECT oid::regclass::text FROM pg_class WHERE relkind = 'r' AND relnamespace = 'public'::regnamespace")
                .query(String.class)
                .list()
                .forEach(table ->
                        plain.execute(
                                "ALTER TABLE " + table + " SET (autovacuum_enabled = false)"));
    }

    private interface Question {
        void ask();
    }

    /** The best of three, so a computer that is busy with something else spoils nothing. */
    private static long milliseconds(Question question) {
        long best = Long.MAX_VALUE;
        for (int i = 0; i < 3; i++) {
            long began = System.nanoTime();
            question.ask();
            best = Math.min(best, (System.nanoTime() - began) / 1_000_000);
        }
        return best;
    }

    private UUID id(String table, String code) {
        return admin.sql("SELECT id FROM " + table + " WHERE public_code = ?")
                .param(code)
                .query(UUID.class)
                .single();
    }

    @Test
    void everyPageOfALargeFleetIsFast() {
        UUID battery = id("component_instance", "LRG-0700");
        UUID drone = id("drone", "LX-0700");
        var all = parts.list("BATTERY", null, null, 200, null);
        assertTrue(all.counts().all() > 1_500);
        assertEquals(200, all.items().size());
        long first = milliseconds(rounds::run);
        assertTrue(first < ROUND, "a round took " + first + " ms");
        assertTrue(work.queue(Status.OPEN, null, 200, null).items().size() > 100);
        Map<String, Question> questions = new TreeMap<>();
        questions.put("all batteries", () -> parts.list("BATTERY", null, null, 200, null));
        questions.put("the next page", () -> parts.list("BATTERY", null, null, 200, all.next()));
        questions.put("a search", () -> parts.list("BATTERY", null, "LT-500700", 50, null));
        questions.put("one battery", () -> parts.part(battery));
        questions.put("one drone", () -> drones.drone(drone));
        var fleet = drones.list(null, null, null, false, 200, null);
        assertTrue(fleet.counts().all() >= 1_000 && fleet.items().size() == 200);
        questions.put("all drones", () -> drones.list(null, null, null, false, 200, null));
        questions.put("drones with work", () -> drones.list(null, null, null, true, 50, null));
        questions.put("the kinds of drones", () -> kinds.models());
        questions.put(
                "the next drones", () -> drones.list(null, null, null, false, 200, fleet.next()));
        questions.put("its tests", () -> tests.ofPart(battery, Set.of(), 50, null));
        questions.put("its history", () -> histories.ofPart(battery, 50, null));
        questions.put("the history of a drone", () -> histories.ofDrone(drone, 50, null));
        questions.put("the test devices", () -> sources.sources());
        questions.put("the fleets", () -> organisation.fleets());
        questions.put("what is to do", () -> work.queue(Status.OPEN, null, 50, null));
        questions.put("the long list of it", () -> work.queue(Status.OPEN, null, 200, null));
        questions.put("batteries like this one", () -> decisions.alike(battery));
        String label = "TEST" + "000000000700" + "7777777777";
        String scanned = "HTTPS://AERIS.EXAMPLE/P/" + label;
        assertEquals("LRG-0700", labels.open(scanned).code());
        assertEquals(1, parts.list("BATTERY", null, scanned, 50, null).items().size());
        questions.put("labels to print", () -> labels.all("BATTERY", null, 200, null));
        questions.put("a scanned label", () -> labels.open(scanned));
        questions.put("a search with it", () -> parts.list("BATTERY", null, scanned, 50, null));
        assertEquals(
                "LX-0700",
                drones.list(null, scanned, null, false, 50, null).items().getFirst().code());
        questions.put(
                "the drone around it", () -> drones.list(null, scanned, null, false, 50, null));
        questions.put("what a stranger sees", () -> passports.of(label));
        Map<String, Long> took = new TreeMap<>();
        questions.forEach((name, question) -> took.put(name, milliseconds(question)));
        System.out.println(
                "A large fleet, in milliseconds: " + took + ", a round of to-dos " + first);
        took.forEach((name, time) -> assertTrue(time < MOST, name + " took " + time + " ms"));
    }

    /**
     * A page that asks the database once for every line is fast in every test of its own, and slow for the customer who
     * grows. So this looks at every list of the contract, also at those that somebody adds next year.
     */
    @Test
    void aLongPageAsksNoMoreQuestionsThanAShortOne() throws Exception {
        rounds.run();
        MockMvc web = MockMvcBuilders.webAppContextSetup(context).build();
        Map<String, String> one =
                Map.of(
                        "{partId}", id("component_instance", "LRG-0700").toString(),
                        "{droneId}", id("drone", "LX-0700").toString(),
                        "{importId}", someFiles().toString());
        Map<String, Integer> asked = new TreeMap<>();
        List<String> wrong = new ArrayList<>();
        for (String address : Contract.lists()) {
            String page = "/api/v3" + address;
            for (var name : one.entrySet()) page = page.replace(name.getKey(), name.getValue());
            String at = page;
            int few = Questions.of(() -> lines(web, at, 2));
            int[] lines = new int[1];
            int many = Questions.of(() -> lines[0] = lines(web, at, 200));
            asked.put(address, many);
            if (lines[0] < 10) wrong.add("%s has only %d lines".formatted(address, lines[0]));
            // A page of two lines can leave out a question, such as the one for photos when neither
            // has one.
            if (many > few + 4)
                wrong.add(
                        "%s: %d questions for two lines, %d for %d"
                                .formatted(address, few, many, lines[0]));
        }
        System.out.println("Questions to the database for one page: " + asked);
        assertEquals(List.of(), wrong);
        assertTrue(asked.values().stream().allMatch(n -> n > 0 && n < 30));
    }

    /** Twelve files with twelve tests each. Gives back the last one. */
    private UUID someFiles() {
        UUID last = null;
        for (int file = 0; file < 12; file++) {
            StringBuilder text =
                    new StringBuilder(
                            "battery,tested_at,capacity_ah,capacity_uncertainty_ah,energy_wh,current_a,cutoff_v,start_c,max_c,cycles\n");
            for (int n = 1; n <= 12; n++)
                text.append(
                        "LRG-%04d,%s,38.%d,0.4,1800,8.2,42,22,31,%d\n"
                                .formatted(
                                        n,
                                        Instant.now()
                                                .minus(Duration.ofHours(3L * file + 1))
                                                .truncatedTo(ChronoUnit.MINUTES),
                                        file % 10,
                                        400 + file));
            byte[] bytes = text.toString().getBytes(StandardCharsets.UTF_8);
            last =
                    imports.start(
                                    "few " + UUID.randomUUID(),
                                    asked(files.add("day-" + file + ".csv", bytes).id()))
                            .id();
        }
        return last;
    }

    private static NewImport asked(UUID file) {
        return new NewImport(
                file,
                UUID.fromString("0a000003-0000-7000-8000-000000000001"),
                "bench-csv",
                new ProtocolName("CAP-DEMO", "1.0"),
                new Reading(null, null, null, null));
    }

    private static int lines(MockMvc web, String address, int limit) {
        try {
            String answer =
                    web.perform(get(address).param("limit", String.valueOf(limit)))
                            .andExpect(status().isOk())
                            .andReturn()
                            .getResponse()
                            .getContentAsString();
            JsonNode page = new ObjectMapper().readTree(answer);
            return page.path(page.has("items") ? "items" : "rows").size();
        } catch (Exception problem) {
            throw new IllegalStateException(address, problem);
        }
    }

    /** On the day when somebody brings the results of the last years, or a laboratory that charges the same few for ever. */
    @ParameterizedTest
    @ValueSource(ints = {1500, 25})
    void tenThousandTestsComeInWithOneFile(int batteries) {
        StringBuilder text =
                new StringBuilder(
                        "battery,tested_at,capacity_ah,capacity_uncertainty_ah,energy_wh,current_a,cutoff_v,start_c,max_c,cycles\n");
        Instant begin = Instant.now().minus(Duration.ofDays(320));
        int each = Math.ceilDiv(10_000, batteries);
        for (int n = 0; n < 10_000; n++) {
            double age = (double) (n / batteries) / each;
            text.append(
                    "LRG-%04d,%s,%.1f,0.4,1800,8.2,42,22,31,%d\n"
                            .formatted(
                                    1 + n % batteries,
                                    begin.plus(
                                                    Duration.ofMinutes(
                                                            (long) (age * 280 * 1440)
                                                                    + n % batteries))
                                            .truncatedTo(ChronoUnit.MINUTES),
                                    40.5 - age * 3.5,
                                    1 + (int) (age * 70)));
        }
        UUID file = files.add("years.csv", text.toString().getBytes(StandardCharsets.UTF_8)).id();
        Map<String, Long> took = new TreeMap<>();
        UUID load = UUID.randomUUID();
        long began = System.nanoTime();
        Import preview = imports.start("large " + load, asked(file));
        took.put("1 the preview", (System.nanoTime() - began) / 1_000_000);
        assertEquals(10_000, preview.added(), preview.toString());
        took.put(
                "2 one page of it",
                milliseconds(() -> imports.get(preview.id(), null, 1, 100, null)));
        began = System.nanoTime();
        Import done = imports.confirm(preview.id(), "confirm " + load);
        took.put("3 adding them", (System.nanoTime() - began) / 1_000_000);
        assertEquals(10_000, done.added());
        assertEquals(batteries, done.batteries());

        // The maker's number of a model was wrong, and every result of its 25,000 tests is
        // calculated anew.
        began = System.nanoTime();
        transaction.executeWithoutResult(status -> {
            UUID model =
                    admin.sql(
                                    "UPDATE battery_model SET rated_capacity_ah = 41.5 WHERE component_type_id = (SELECT component_type_id FROM component_instance WHERE public_code = 'LRG-0001') RETURNING component_type_id")
                            .query(UUID.class)
                            .single();
            events.publishEvent(new RatedCapacityChanged(model));
        });
        took.put("4 a model with new numbers", (System.nanoTime() - began) / 1_000_000);

        began = System.nanoTime();
        Import gone = imports.takeBack(done.id(), "back " + load, "Only a test of AERIS");
        took.put("5 taking them back", (System.nanoTime() - began) / 1_000_000);
        assertEquals(0, gone.takenBack().kept());
        System.out.println(
                "Ten thousand tests of "
                        + batteries
                        + " batteries in one file, in milliseconds: "
                        + took);
        took.forEach((name, time) -> assertTrue(time < FILE, name + " took " + time + " ms"));
    }
}
