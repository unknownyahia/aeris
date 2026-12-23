package aeris.operations;

import static org.junit.jupiter.api.Assertions.*;

import aeris.operations.application.CheckpointJob;
import aeris.operations.application.CleanUpJob;
import aeris.operations.application.HistoryCheckJob;
import aeris.operations.application.NightJob;
import aeris.operations.application.NightShift;
import aeris.shared.TestDatabase;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** What AERIS does while everybody sleeps. */
@SpringBootTest
class NightShiftTest {
    private static final Path FILE = Path.of("target/checkpoints", CheckpointJob.FILE);
    private static final UUID BATTERY = UUID.fromString("0a000005-0000-7000-8000-000000000142");
    private static final UUID TEST = UUID.fromString("0a000012-0000-7000-8000-000000000911");
    @Autowired private NightShift shift;
    @Autowired private CheckpointJob checkpoint;
    @Autowired private HistoryCheckJob check;
    @Autowired private CleanUpJob cleanUp;
    @Autowired private List<NightJob> jobs;
    @Autowired private JdbcClient admin;
    @Autowired private JdbcTemplate old;
    @Autowired private ObjectMapper json;

    /** The jobs look at all histories, so nothing else may work in the same database. */
    @DynamicPropertySource
    static void ownDatabase(DynamicPropertyRegistry registry) {
        String address = TestDatabase.fresh("aeris_test_night");
        registry.add("spring.datasource.url", () -> address);
    }

    @BeforeEach
    void aNewNight() throws Exception {
        admin.sql("DELETE FROM background_job").update();
        admin.sql("DELETE FROM history_alarm").update();
        Files.deleteIfExists(FILE);
    }

    private long count(String sql) {
        return admin.sql(sql).query(Long.class).single();
    }

    @Test
    void twoServersTakeOnlyOneCheckpointANight() throws Exception {
        long before = count("SELECT count(*) FROM history_checkpoint");
        CompletableFuture.allOf(
                        IntStream.range(0, 6)
                                .mapToObj(i -> CompletableFuture.runAsync(shift::run))
                                .toArray(CompletableFuture[]::new))
                .join();
        shift.run();
        assertEquals(1, count("SELECT count(*) FROM history_checkpoint") - before);
        assertEquals(1, Files.readAllLines(FILE).size());
        assertEquals(
                jobs.size(),
                count(
                        "SELECT count(*) FROM background_job WHERE finished_at IS NOT NULL AND done_until = night"));

        admin.sql("UPDATE background_job SET night = night - 1").update();
        shift.run();
        assertEquals(2, Files.readAllLines(FILE).size(), "the next night brings the next one");
    }

    @Test
    void theLineOutsideFitsTheDatabase() throws Exception {
        checkpoint.work(LocalDate.now(), null);
        JsonNode line = json.readTree(Files.readString(FILE));
        var stored =
                admin.sql(
                                "SELECT fingerprint, chains, links, stored_outside_at IS NOT NULL, stored_outside_where FROM history_checkpoint WHERE id = ?")
                        .param(line.get("checkpoint").asLong())
                        .query((r, n) ->
                                List.of(
                                        r.getString(1),
                                        r.getLong(2),
                                        r.getLong(3),
                                        r.getBoolean(4),
                                        r.getString(5)))
                        .single();
        assertEquals(
                List.of(
                        line.get("fingerprint").asString(),
                        line.get("histories").asLong(),
                        line.get("records").asLong(),
                        true,
                        CheckpointJob.FILE),
                stored);
        assertTrue(line.get("records").asLong() > 400);
        assertEquals(
                line.get("fingerprint").asString(),
                admin.sql("SELECT fingerprint FROM history_fingerprint_at(?::timestamptz)")
                        .param(line.get("takenAt").asString())
                        .query(String.class)
                        .single(),
                "worked out again from the seals, up to the microsecond");
    }

    @Test
    void aSecretChangeIsFoundOnceAndNothingIsRepaired() {
        assertTrue(check.work(LocalDate.now(), null).endsWith("0 with a problem"));
        TestDatabase.withoutHistoryRules(
                old, "UPDATE evidence_value SET value = value + 1 WHERE evidence_id = ?", TEST);
        try {
            assertTrue(check.work(LocalDate.now(), null).endsWith("1 with a problem"));
            assertTrue(check.work(LocalDate.now(), null).endsWith("1 with a problem"));
            assertEquals(
                    List.of(BATTERY + " evidence the record was changed"),
                    admin.sql(
                                    "SELECT asset_id || ' ' || table_name || ' ' || problem FROM history_alarm")
                            .query(String.class)
                            .list());
        } finally {
            TestDatabase.withoutHistoryRules(
                    old, "UPDATE evidence_value SET value = value - 1 WHERE evidence_id = ?", TEST);
        }
    }

    @Test
    void thirtyNightsCheckEveryHistoryAndMissedNightsAreMadeUpFor() {
        long all = count("SELECT count(*) FROM history_chain");
        LocalDate today = LocalDate.of(2027, 3, 15);
        long one =
                IntStream.range(0, 30)
                        .mapToLong(i -> checked(today.plusDays(i), today.plusDays(i - 1L)))
                        .sum();
        assertEquals(all, one);
        assertEquals(all, checked(today, null), "the first night checks everything");
        assertEquals(all, checked(today, today.minusDays(90)));
        assertEquals(
                checked(today, today.minusDays(1))
                        + checked(today.minusDays(1), today.minusDays(2)),
                checked(today, today.minusDays(2)));
    }

    private long checked(LocalDate night, LocalDate lastDone) {
        return Long.parseLong(check.work(night, lastDone).split(" ")[0]);
    }

    @Test
    void whatHasExpiredIsRemoved() {
        assertEquals("nothing to remove", cleanUp.work(LocalDate.now(), null));
        admin.sql(
                        """
                        INSERT INTO answered_request (person_id, key, operation, request_sha256, created_at)
                        SELECT id, 'night-key-' || g, 'test', repeat('0', 64), now() - g * interval '1 day' FROM person, generate_series(0, 4) g WHERE display_name = 'Omar Farouk'
                        """)
                .update();
        assertEquals("removed 3 answers", cleanUp.work(LocalDate.now(), null));
        assertEquals(2, count("SELECT count(*) FROM answered_request"));
        admin.sql("DELETE FROM answered_request").update();
    }

    @Test
    void theNightShiftCannotReadCustomerData() {
        assertFalse(
                admin.sql("SELECT has_table_privilege('aeris_retention', 'evidence', 'SELECT')")
                        .query(Boolean.class)
                        .single());
    }
}
