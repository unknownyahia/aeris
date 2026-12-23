package aeris.demo;

import static org.junit.jupiter.api.Assertions.*;

import aeris.assessment.api.Finding;
import aeris.assessment.api.Finding.Code;
import aeris.assessment.api.Health;
import aeris.assessment.capacity.CapacityRetention;
import aeris.decisions.api.Decision;
import aeris.decisions.api.WorkKind;
import aeris.decisions.application.DecisionService;
import aeris.decisions.application.WorkRounds;
import aeris.evidence.api.Basis;
import aeris.evidence.api.CapacityTests;
import aeris.evidence.api.FileKeeper;
import aeris.evidence.api.Import;
import aeris.evidence.api.ProtocolName;
import aeris.evidence.application.FileService;
import aeris.evidence.application.ImportService;
import aeris.evidence.internal.FileStore;
import aeris.shared.Days;
import aeris.shared.TestDatabase;
import aeris.testing.TestActors;
import aeris.views.application.HistoryViews;
import aeris.views.application.PartViews;
import aeris.views.application.WorkViews;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;

/** The made-up year of "Doha Agri Drones" follows the same rules as real records. */
@SpringBootTest
class DemoStoryTest {
    @Autowired private JdbcClient admin;
    @Autowired private TransactionTemplate transaction;
    @Autowired private CapacityTests tests;
    @Autowired private PartViews parts;
    @Autowired private HistoryViews histories;
    @Autowired private FileKeeper keeper;
    @Autowired private FileStore store;
    @Autowired private DecisionService decisions;
    @Autowired private WorkRounds rounds;
    @Autowired private WorkViews work;
    @Autowired private ImportService imports;
    @Autowired private FileService files;

    /** Other tests empty the tables, so the demo gets a database of its own. */
    @DynamicPropertySource
    static void ownDatabase(DynamicPropertyRegistry registry) {
        String address = TestDatabase.fresh("aeris_test_demo");
        registry.add("spring.datasource.url", () -> address);
    }

    private record Stored(UUID test, BigDecimal retention, BigDecimal uncertainty) {}

    @Test
    void everyResultOfTheDemoIsWhatTheMethodCalculates() {
        List<Stored> stored =
                admin.sql(
                                """
                                SELECT x.evidence_id, a.capacity_retention, a.uncertainty FROM part_assessment a JOIN part_assessment_evidence x ON x.assessment_id = a.id
                                 WHERE a.id::text LIKE '0a000013-%'
                                """)
                        .query((r, n) ->
                                new Stored(
                                        r.getObject(1, UUID.class),
                                        r.getBigDecimal(2),
                                        r.getBigDecimal(3)))
                        .list();
        assertTrue(stored.size() > 80);
        for (Stored s : stored) {
            var test = transaction.execute(t -> tests.get(List.of(s.test())).getFirst());
            assertEquals(Basis.SIMULATED, test.basis());
            var result = CapacityRetention.of(test, true);
            assertEquals(List.of(), result.reasons());
            assertEquals(s.retention(), result.retention());
            assertEquals(s.uncertainty(), result.uncertainty());
            assertFalse(
                    CapacityRetention.of(test, false).valid(),
                    "the same numbers never count for a real organisation");
        }
    }

    @Test
    void theDemoShowsEveryKindOfBattery() {
        var batteries =
                parts.list("BATTERY", null, "BAT-0", 200, null).items().stream()
                        .filter(p -> p.code().matches("BAT-0\\d{3}"))
                        .filter(p -> p.where().state() != PartViews.State.RETIRED)
                        .toList();
        var words =
                batteries.stream()
                        .collect(
                                Collectors.groupingBy(
                                        p -> p.health() == null ? "none" : p.health().word().name(),
                                        Collectors.counting()));
        assertEquals(
                "{GOOD=19, WEAK=4, WORN=9, none=7}", new java.util.TreeMap<>(words).toString());
        assertTrue(
                batteries.stream()
                        .map(PartViews.Summary::health)
                        .allMatch(h ->
                                h == null || (h.simulated() && h.status() == Health.Status.VALID)));
        var atTheShop =
                batteries.stream()
                        .filter(p -> p.where().state() == PartViews.State.WITH_OTHER_ORGANISATION)
                        .toList();
        assertEquals(List.of("BAT-0088"), atTheShop.stream().map(PartViews.Summary::code).toList());
        assertEquals(12, batteries.stream().filter(p -> p.where().drone() != null).count());
    }

    @Test
    void theDecisionsOfTheDemoSayWhyAndWhyNot() {
        var all = decisions.all(null, null, 50, null).items();
        assertEquals(14, all.size());
        assertEquals(List.of("BAT-0050"), codes(all, d -> d.others() == null));
        assertEquals(
                List.of("BAT-0052"), codes(all, d -> d.others() != null && d.others().isEmpty()));
        assertEquals(List.of("BAT-0076", "BAT-0066"), codes(all, d -> !d.opinions().isEmpty()));
        var newest = all.getFirst();
        assertEquals("46.1", newest.health().retentionPercent().toPlainString());
        assertEquals(Health.Word.of(newest.health().retentionPercent()), newest.health().word());
        assertEquals(Code.SIMULATED, newest.findings().getFirst().code());
        assertTrue(
                all.stream()
                        .filter(d -> d.others() != null)
                        .allMatch(d ->
                                d.health().assessmentId().equals(d.assessmentId())
                                        && d.health().word()
                                                == Health.Word.of(d.health().retentionPercent())));
    }

    private static long count(WorkViews.Queue queue, WorkKind kind) {
        return queue.items().stream().filter(i -> i.kind() == kind).count();
    }

    private static List<String> codes(List<Decision> all, Predicate<Decision> which) {
        return all.stream().filter(which).map(d -> d.part().code()).toList();
    }

    @Test
    void theDemoHasSomethingToDo() {
        rounds.run();
        var queue = work.queue(WorkViews.Status.OPEN, null, 50, null);
        assertEquals(
                "10 decisions, 2 numbers, 1 slip, 3 tests, 1 outcome",
                count(queue, WorkKind.DECISION_NEEDED)
                        + " decisions, "
                        + count(queue, WorkKind.IDENTITY_DISPUTED)
                        + " numbers, "
                        + count(queue, WorkKind.SAME_SLIP)
                        + " slip, "
                        + count(queue, WorkKind.TEST_DUE)
                        + " tests, "
                        + count(queue, WorkKind.OUTCOME_MISSING)
                        + " outcome");
        assertEquals(
                "BAT-0098", queue.items().getFirst().part().code(), "the weakest one that flies");
        var slip = queue.items().stream().filter(i -> i.lesson() != null).findFirst().orElseThrow();
        assertEquals("Bench 2", slip.lesson().device());
        assertNull(slip.lesson().person(), "two people, one bench");
        assertEquals(10, queue.later().size());
    }

    @Test
    void theTableToTryFitsTheDemoAndHasOneMistakeOfEachKind() {
        String table = imports.template();
        assertFalse(table.contains("{"), "every day is a day");
        UUID file =
                files.add("results-of-bench-1.csv", table.getBytes(StandardCharsets.UTF_8)).id();
        UUID bench = UUID.fromString("0a000003-0000-7000-8000-000000000001");
        var asked =
                new ImportService.NewImport(
                        file,
                        bench,
                        "bench-csv",
                        new ProtocolName("CAP-DEMO", "1.0"),
                        new Import.Reading(Days.ZONE, null, null, null));
        UUID id = imports.start("the table to try", asked).id();
        Import look = imports.get(id, null, 1, 50, null);
        assertEquals("6 1 5", look.added() + " " + look.known() + " " + look.refused());
        assertEquals(
                List.of("BAT-O142", "HT-90417", "HT-90418"),
                look.unknown().stream().map(Import.Unknown::number).sorted().toList());
        assertEquals(
                List.of("3 BETTER_THAN_BEFORE"),
                look.rows().stream()
                        .flatMap(row -> row.warnings().stream().map(w -> row.row() + " " + w))
                        .toList(),
                "one strange value, and the others are like every day");
        assertEquals(
                List.of("operator"), look.ignored(), "a column that AERIS does not know is named");
    }

    @Test
    void theHistoryOfTheDemoIsComplete() {
        assertEquals(
                0,
                admin.sql(
                                "SELECT count(*) FROM history_chain c, check_history(c.asset_id) WHERE c.asset_id::text LIKE '0a0000%'")
                        .query(Integer.class)
                        .single());
        assertEquals(
                1,
                admin.sql("SELECT count(*) FROM organisation WHERE id = ? AND demo")
                        .param(TestActors.ORGANISATION)
                        .query(Integer.class)
                        .single());
    }

    @Test
    void theFilesOfTheDemoAreThereAndFitTheirFingerprints() {
        record File(UUID key, String sha256, int size, String kind) {}
        List<File> stored =
                admin.sql(
                                "SELECT storage_key, sha256, size_bytes, media_type FROM stored_file WHERE id::text LIKE '0a0000%' ORDER BY id")
                        .query((r, n) ->
                                new File(
                                        r.getObject(1, UUID.class),
                                        r.getString(2),
                                        r.getInt(3),
                                        r.getString(4)))
                        .list();
        assertEquals(5, stored.size());
        for (File file : stored) {
            assertTrue(keeper.isWhole(file.key(), file.sha256()), "db/demo/files/" + file.key());
            Path content = store.find(file.key(), false).orElseThrow();
            assertEquals(file.size(), content.toFile().length());
            assertEquals(
                    file.kind().startsWith("image/"), store.find(file.key(), true).isPresent());
        }
        UUID battery = id("component_instance", "BAT-0142");
        UUID last =
                admin.sql(
                                "SELECT id FROM evidence WHERE component_instance_id = ? AND kind = 'CAPACITY_TEST' ORDER BY observed_at DESC LIMIT 1")
                        .param(battery)
                        .query(UUID.class)
                        .single();
        assertEquals(
                List.of("Capacity test HT-88213.pdf", "Display of the tester.jpg"),
                admin.sql(
                                "SELECT f.original_name FROM evidence_file x JOIN stored_file f ON f.id = x.file_id WHERE x.evidence_id = ? ORDER BY 1")
                        .param(last)
                        .query(String.class)
                        .list());
    }

    private UUID id(String table, String code) {
        return admin.sql("SELECT id FROM " + table + " WHERE public_code = ?")
                .param(code)
                .query(UUID.class)
                .single();
    }

    private List<String> texts(List<HistoryViews.Entry> entries) {
        return entries.stream()
                .map(e ->
                        e.text()
                                + " / "
                                + (e.organisation() == null ? "-" : e.organisation().name())
                                + " / "
                                + (e.person() == null ? "-" : e.person().name()))
                .toList();
    }

    @Test
    void aHistoryReadsLikeASmallStory() {
        UUID battery = id("component_instance", "BAT-0142");
        assertEquals(
                List.of(
                        "Capacity test: 34.0 ± 0.4 Ah, 83% left, simulated / Doha Agri Drones / Sami Haddad",
                        "Resistance test: 18.6 ± 0.5 mΩ, simulated / Doha Agri Drones / Sami Haddad",
                        "Capacity test: 34.3 ± 0.4 Ah, 84% left, simulated / Doha Agri Drones / Sami Haddad",
                        "Put into AX-07 / Doha Agri Drones / Sami Haddad",
                        "No longer shared with Al Wakra Drone Repair / Doha Agri Drones / Noor Al-Ali"),
                texts(histories.ofPart(battery, 5, null).items()));
        List<String> all = texts(histories.ofPart(battery, 50, null).items());
        assertEquals(12, all.size());
        assertTrue(
                all.contains(
                        "Taken out of AX-02. Weaker than the others / Doha Agri Drones / Sami Haddad"));
        assertTrue(
                all.contains(
                        "Capacity test: 3.69 ± 0.4 Ah, 9% left, simulated. Corrected later / Al Wakra Drone Repair / -"));
        assertTrue(
                all.stream()
                        .anyMatch(t ->
                                t.startsWith("Correction of the test of ")
                                        && t.endsWith(
                                                ": 36.9 ± 0.4 Ah, 90% left, simulated. Decimal point was wrong / Al Wakra Drone Repair / -")));
        assertEquals(
                "Registered with the number HT-88213 / Doha Agri Drones / Noor Al-Ali",
                all.getLast());

        List<String> drone = texts(histories.ofDrone(id("drone", "AX-07"), 50, null).items());
        assertEquals(
                "Registered / Doha Agri Drones / Noor Al-Ali",
                drone.getLast(),
                "nothing else happened to it on the day when the demo was loaded");
        assertEquals(
                0,
                admin.sql("SELECT count(*) FROM drone_change WHERE drone_id = ?")
                        .param(id("drone", "AX-07"))
                        .query(Integer.class)
                        .single());
        assertTrue(
                drone.contains(
                        "Battery: BAT-0085 out, BAT-0142 in. Voltage drops under load / Doha Agri Drones / Sami Haddad"));
        assertTrue(
                drone.contains(
                        "Motor 3: MOT-0313 out, MOT-0335 in. Noisy bearing / Doha Agri Drones / Sami Haddad"));
        assertTrue(
                drone.contains(
                        "BAT-0142 tested: 34.0 ± 0.4 Ah, 83% left, simulated / Doha Agri Drones / Sami Haddad"));
        assertTrue(
                drone.contains("Propellers checked: no cracks / Doha Agri Drones / Layla Mansour"));

        assertTrue(
                texts(histories.ofPart(id("component_instance", "BAT-0088"), 50, null).items())
                        .contains(
                                "Handed to Al Wakra Drone Repair. Two weak cells / Doha Agri Drones / Noor Al-Ali"));
        assertEquals(
                List.of(
                        "Number HT-88109 recorded. BAT-0163 carries the same number / Doha Agri Drones / Sami Haddad",
                        "Registered without a number. Old glue covers the plate / Doha Agri Drones / Noor Al-Ali"),
                texts(histories.ofPart(id("component_instance", "BAT-0118"), 50, null).items()));
        List<String> renewed =
                texts(histories.ofPart(id("component_instance", "BAT-0121"), 50, null).items());
        assertTrue(
                renewed.contains(
                        "New electronics after 194 cycles. The old electronics lost the connection / Doha Agri Drones / Layla Mansour"));
        assertTrue(
                renewed.contains(
                        "Number BMS-10441 was replaced. New electronics / Doha Agri Drones / Layla Mansour"));
    }

    @Test
    void oneBatteryShowsWhatADoubtLooksLike() {
        var battery = parts.part(id("component_instance", "BAT-0134"));
        assertEquals("81.7", battery.health().retentionPercent().toPlainString());
        assertEquals(
                List.of("SIMULATED", "SECOND_TEST_DIFFERS"),
                battery.findings().stream()
                        .filter(f -> f.says() == Finding.Side.AGAINST)
                        .map(f -> f.code().name())
                        .toList());
        assertEquals(
                List.of("The cable of Bench 1 was loose in that week"),
                battery.findings().stream()
                        .filter(f -> f.says() == Finding.Side.SAID)
                        .map(Finding::text)
                        .toList(),
                "and a person knows why");
    }

    @Test
    void pageAfterPageGivesTheSameHistoryAsOneLongPage() {
        UUID drone = id("drone", "AX-08");
        List<UUID> inOne =
                histories.ofDrone(drone, 200, null).items().stream()
                        .map(HistoryViews.Entry::id)
                        .toList();
        List<UUID> inPages = new java.util.ArrayList<>();
        String next = null;
        do {
            var page = histories.ofDrone(drone, 3, next);
            page.items().forEach(e -> inPages.add(e.id()));
            next = page.next();
        } while (next != null);
        assertEquals(inOne, inPages);
        assertTrue(inOne.size() > 10);
        assertEquals(inOne.size(), new java.util.HashSet<>(inOne).size());
    }
}
