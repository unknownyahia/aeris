package aeris.assessment.capacity;

import aeris.assessment.api.Assessment;
import aeris.assessment.api.Finding;
import aeris.assessment.api.Health;
import aeris.assessment.api.HealthReason;
import aeris.assessment.api.Standing;
import aeris.assessment.api.Standings;
import aeris.shared.Days;
import aeris.shared.UuidV7;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Results in the database, and what they say about a part today. */
@Repository
class CapacityAssessmentStore implements Standings {
    /** After so many days, or so many more cycles, a new test is due. */
    static final int DAYS = 180;

    static final int CYCLES = 50;

    /** What a result keeps of its test, so it can be read without the test. */
    record Kept(
            BigDecimal capacityAh,
            BigDecimal capacityUncertaintyAh,
            BigDecimal ratedCapacityAh,
            Instant measuredAt,
            Integer cycles,
            Map<String, Object> inputs) {}

    private static final String RESULT =
            """
            SELECT a.id, a.component_instance_id, a.kind, a.method_code, a.method_version, a.status, a.capacity_retention, a.uncertainty, a.reasons,
                   a.simulated, a.result::text, a.assessed_at
            """;
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    CapacityAssessmentStore(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    boolean demo() {
        return jdbc.sql("SELECT demo FROM organisation WHERE id = app_organisation()")
                .query(Boolean.class)
                .single();
    }

    /** For each test that has a result, the fingerprint of what went into the last one. */
    Map<UUID, String> lastInputs(Collection<UUID> tests) {
        Map<UUID, String> found = new HashMap<>();
        jdbc.sql(
                        """
                        SELECT DISTINCT ON (x.evidence_id) x.evidence_id, a.input_sha256 FROM part_assessment a JOIN part_assessment_evidence x ON x.assessment_id = a.id
                         WHERE x.evidence_id = ANY (?) AND a.method_code = ? ORDER BY x.evidence_id, a.assessed_at DESC
                        """)
                .params(tests.toArray(UUID[]::new), CapacityRetention.METHOD)
                .query(row -> {
                    found.put(row.getObject(1, UUID.class), row.getString(2));
                });
        return found;
    }

    record New(
            UUID part,
            UUID evidence,
            CapacityRetention.Result result,
            Kept kept,
            String inputSha256) {}

    private record ResultRow(
            UUID id,
            UUID part,
            UUID test,
            String status,
            BigDecimal retention,
            BigDecimal uncertainty,
            List<HealthReason> reasons,
            boolean simulated,
            String sha,
            Kept result) {}

    void insert(List<New> results, UUID organisation, UUID person) {
        if (results.isEmpty()) return;
        String rows =
                json.writeValueAsString(
                        results.stream().map(CapacityAssessmentStore::row).toList());
        jdbc.sql(
                        """
                        INSERT INTO part_assessment (id, component_instance_id, kind, method_code, method_version, status, capacity_retention, uncertainty,
                                                     reasons, simulated, input_sha256, result, organisation_id, assessed_by)
                        SELECT r.id, r.part, 'MEASURED_CAPACITY', :method, :version, r.status, r.retention, r.uncertainty, r.reasons, r.simulated, r.sha, r.result,
                               :organisation, :person
                          FROM jsonb_to_recordset(CAST(:rows AS jsonb)) AS r(id uuid, part uuid, status text, retention numeric, uncertainty numeric,
                               reasons text[], simulated boolean, sha text, result jsonb)
                        """)
                .param("method", CapacityRetention.METHOD)
                .param("version", CapacityRetention.VERSION)
                .param("rows", rows)
                .param("organisation", organisation)
                .param("person", person)
                .update();
        jdbc.sql(
                        """
                        INSERT INTO part_assessment_evidence (assessment_id, evidence_id)
                        SELECT r.id, r.test FROM jsonb_to_recordset(CAST(? AS jsonb)) AS r(id uuid, test uuid)
                        """)
                .param(rows)
                .update();
    }

    private static ResultRow row(New one) {
        CapacityRetention.Result result = one.result();
        return new ResultRow(
                UuidV7.generate(),
                one.part(),
                one.evidence(),
                result.valid() ? "VALID" : "INSUFFICIENT_DATA",
                result.retention(),
                result.uncertainty(),
                List.copyOf(result.reasons()),
                result.simulated(),
                one.inputSha256(),
                one.kept());
    }

    private Health health(ResultSet row) throws SQLException {
        Kept kept = json.readValue(row.getString("result"), Kept.class);
        BigDecimal retention = percent(row.getBigDecimal("capacity_retention"));
        return new Health(
                Health.Status.valueOf(row.getString("status")),
                retention,
                percent(row.getBigDecimal("uncertainty")),
                retention == null ? null : Health.Word.of(retention),
                kept.capacityAh(),
                kept.capacityUncertaintyAh(),
                kept.ratedCapacityAh(),
                kept.measuredAt(),
                kept.cycles(),
                Arrays.stream((String[]) row.getArray("reasons").getArray())
                        .map(HealthReason::valueOf)
                        .toList(),
                Health.Kind.valueOf(row.getString("kind")),
                row.getBoolean("simulated"),
                row.getTimestamp("assessed_at").toInstant(),
                row.getObject("id", UUID.class));
    }

    private static BigDecimal percent(BigDecimal share) {
        return share == null ? null : share.movePointRight(2).setScale(1, RoundingMode.HALF_UP);
    }

    /** The results of a part, the newest test first. */
    List<Assessment> ofPart(UUID part, Instant before, UUID beforeId, int limit) {
        return jdbc.sql(
                        ONE
                                + """
                                 WHERE a.component_instance_id = :part
                                   AND (CAST(:before AS timestamptz) IS NULL OR (a.assessed_at, a.id) < (:before, CAST(:id AS uuid)))
                                 ORDER BY a.assessed_at DESC, a.id DESC LIMIT :limit
                                """)
                .param("part", part)
                .param("before", before == null ? null : Timestamp.from(before))
                .param("id", beforeId)
                .param("limit", limit)
                .query(this::assessment)
                .list();
    }

    Optional<Assessment> get(UUID id) {
        return jdbc.sql(ONE + " WHERE a.id = ?").param(id).query(this::assessment).optional();
    }

    /** Replaced by the next result of the same test, or by the first result of the test that corrects it. */
    private static final String ONE =
            RESULT
                    + """
                    , ARRAY(SELECT x.evidence_id FROM part_assessment_evidence x WHERE x.assessment_id = a.id ORDER BY 1) AS tests,
                      (SELECT n.id FROM part_assessment_evidence x
                         JOIN evidence e ON e.id = x.evidence_id OR e.corrects_evidence_id = x.evidence_id
                         JOIN part_assessment_evidence y ON y.evidence_id = e.id
                         JOIN part_assessment n ON n.id = y.assessment_id AND n.assessed_at > a.assessed_at
                        WHERE x.assessment_id = a.id ORDER BY n.assessed_at LIMIT 1) AS replaced_by,
                      EXISTS (SELECT 1 FROM part_assessment_evidence x JOIN evidence_withdrawal w ON w.evidence_id = x.evidence_id WHERE x.assessment_id = a.id) AS withdrawn
                      FROM part_assessment a
                    """;

    private Assessment assessment(ResultSet row, int n) throws SQLException {
        return new Assessment(
                row.getObject("id", UUID.class),
                row.getObject("component_instance_id", UUID.class),
                Health.Kind.valueOf(row.getString("kind")),
                row.getString("method_code"),
                row.getString("method_version"),
                health(row),
                List.of((UUID[]) row.getArray("tests").getArray()),
                json.readValue(row.getString("result"), Kept.class).inputs(),
                row.getObject("replaced_by", UUID.class),
                row.getBoolean("withdrawn"));
    }

    /** Where parts stand, as the database keeps it. A part that is not ours any more has no line there. */
    private static final String KEPT =
            "(SELECT k.component_instance_id AS part, k.* FROM standings_of(CAST(:parts AS uuid[])) k) s";

    /** The same, worked out from the tests that we may see. An old owner sees those of the own time. */
    private static final String FROM_TESTS = "standing_now(CAST(:parts AS uuid[])) s";

    /** The first time that somebody saw more cycles than a result is good for. */
    private static final String CYCLES_OVER =
            """
            CASE WHEN s.cycles_since > s.cycles + :cycles
                 THEN (SELECT min(t.observed_at) FROM current_evidence t JOIN evidence_value v ON v.evidence_id = t.id AND v.property_code = 'CYCLE_COUNT'
                        WHERE t.component_instance_id = s.part AND t.observed_at > s.tested_at AND v.value > s.cycles + :cycles) END AS cycles_over
            """;

    private interface Line<T> {
        T read(ResultSet row) throws SQLException;
    }

    private <T> Map<UUID, T> lines(
            Collection<UUID> parts, String question, String from, Line<T> line) {
        Map<UUID, T> found = new HashMap<>();
        if (!parts.isEmpty())
            jdbc.sql(question.formatted(from))
                    .param("parts", parts.toArray(UUID[]::new))
                    .param("cycles", CYCLES)
                    .query(row -> {
                        found.put(row.getObject("part", UUID.class), line.read(row));
                    });
        return found;
    }

    private <T> Map<UUID, T> lines(Collection<UUID> parts, String question, Line<T> line) {
        Map<UUID, T> found = lines(parts, question, KEPT, line);
        if (found.size() < parts.size())
            found.putAll(
                    lines(
                            parts.stream().filter(part -> !found.containsKey(part)).toList(),
                            question,
                            FROM_TESTS,
                            line));
        found.values().removeIf(Objects::isNull);
        return found;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<UUID, BigDecimal> percent(Collection<UUID> parts) {
        return lines(
                parts,
                "SELECT s.part, s.capacity_retention, CAST(:cycles AS integer) FROM %s",
                row -> percent(row.getBigDecimal("capacity_retention")));
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<UUID, LocalDate> due(Collection<UUID> parts) {
        return lines(
                parts,
                "SELECT s.part, s.tested_at, " + CYCLES_OVER + " FROM %s",
                CapacityAssessmentStore::due);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<UUID, Standing> of(Collection<UUID> parts) {
        return lines(
                parts,
                RESULT
                        + ", s.part, s.test_id, s.tested_at, s.last_test_at AS last_test, "
                        + CYCLES_OVER
                        + " FROM %s LEFT JOIN part_assessment a ON a.id = s.assessment_id",
                this::standing);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public List<Finding> findings(UUID part, Health health) {
        if (health == null || health.status() != Health.Status.VALID) return List.of();
        List<HowSure.Tested> tests =
                jdbc.sql(
                                """
                                SELECT e.id, a.*
                                  FROM current_evidence e
                                  JOIN LATERAL (
                                """
                                        + RESULT
                                        + """
                                         FROM part_assessment_evidence x JOIN part_assessment a ON a.id = x.assessment_id WHERE x.evidence_id = e.id
                                        ORDER BY a.assessed_at DESC, a.id DESC LIMIT 1) a ON a.status = 'VALID'
                                         WHERE e.component_instance_id = ? AND e.kind = 'CAPACITY_TEST' ORDER BY e.observed_at DESC, e.recorded_at DESC LIMIT 12
                                        """)
                        .param(part)
                        .query((row, n) -> tested(row.getObject(1, UUID.class), health(row)))
                        .list();
        if (tests.isEmpty()) return List.of();
        HowSure.Tested newest = tests.getFirst();
        return HowSure.of(
                newest,
                tests.subList(1, tests.size()),
                around(part, newest, health.reasons().contains(HealthReason.TEST_TOO_OLD)),
                Instant.now());
    }

    private static HowSure.Tested tested(UUID evidence, Health h) {
        return new HowSure.Tested(
                evidence,
                h.measuredAt(),
                h.capacityAh(),
                h.capacityUncertaintyAh(),
                h.ratedCapacityAh(),
                h.retentionPercent(),
                h.uncertaintyPercent(),
                h.cycles(),
                h.simulated());
    }

    private HowSure.Around around(UUID part, HowSure.Tested newest, boolean tooOld) {
        List<HowSure.Remark> remarks =
                jdbc.sql(
                                """
                                SELECT id, observed_at, note FROM current_evidence WHERE component_instance_id = ? AND kind = 'INSPECTION' AND observed_at >= ?
                                 ORDER BY observed_at DESC LIMIT 3
                                """)
                        .params(
                                part,
                                Timestamp.from(
                                        Days.of(newest.at()).atStartOfDay(Days.ZONE).toInstant()))
                        .query((r, n) ->
                                new HowSure.Remark(
                                        r.getObject(1, UUID.class),
                                        r.getTimestamp(2).toInstant(),
                                        r.getString(3)))
                        .list();
        return jdbc.sql(
                        """
                        SELECT 'FASTER_THAN_POSSIBLE' = ANY (e.warnings), e.recorded_by IS NULL,
                               (SELECT f.original_name FROM evidence_file x JOIN stored_file f ON f.id = x.file_id
                                 WHERE x.evidence_id = e.id AND f.scan_status = 'CLEAN' AND f.removed_at IS NULL ORDER BY f.media_type LIKE 'image/%', f.uploaded_at, f.id LIMIT 1),
                               (SELECT f.original_name FROM evidence_import x JOIN import_batch i ON i.id = x.import_batch_id JOIN stored_file f ON f.id = i.file_id WHERE x.evidence_id = e.id),
                               EXISTS (SELECT 1 FROM evidence_file x JOIN stored_file f ON f.id = x.file_id WHERE x.evidence_id = e.id AND f.scan_status = 'WAITING'),
                               EXISTS (SELECT 1 FROM part_identifier n WHERE n.component_instance_id = e.component_instance_id AND n.status = 'DISPUTED')
                          FROM evidence e WHERE e.id = ?
                        """)
                .param(newest.evidence())
                .query((r, n) ->
                        new HowSure.Around(
                                r.getBoolean(1),
                                r.getBoolean(2),
                                r.getString(3),
                                r.getString(4),
                                r.getBoolean(5),
                                r.getBoolean(6),
                                tooOld,
                                remarks))
                .single();
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<UUID, Health> results(Collection<UUID> assessments) {
        Map<UUID, Health> found = new HashMap<>();
        jdbc.sql(RESULT + " FROM part_assessment a WHERE a.id = ANY (?)")
                .param(assessments.toArray(UUID[]::new))
                .query(row -> {
                    found.put(row.getObject("id", UUID.class), health(row));
                });
        return found;
    }

    /** 180 days after the newest test, or on the day when somebody saw 50 more cycles. */
    private static LocalDate due(ResultSet row) throws SQLException {
        Timestamp tested = row.getTimestamp("tested_at");
        if (tested == null) return null;
        LocalDate due = Days.of(tested.toInstant()).plusDays(DAYS);
        Timestamp over = row.getTimestamp("cycles_over");
        return over != null && Days.of(over.toInstant()).isBefore(due)
                ? Days.of(over.toInstant())
                : due;
    }

    private Standing standing(ResultSet row) throws SQLException {
        Timestamp last = row.getTimestamp("last_test");
        LocalDate due = due(row);
        if (due == null)
            return last == null
                    ? Standing.UNTESTED
                    : new Standing(null, null, last.toInstant(), null);
        Health health = row.getString("status") == null ? null : health(row);
        if (health != null
                && health.status() == Health.Status.VALID
                && !Days.of(Instant.now()).isBefore(due)) health = tooOld(health);
        return new Standing(row.getObject("test_id", UUID.class), health, last.toInstant(), due);
    }

    private static Health tooOld(Health h) {
        List<HealthReason> reasons = new ArrayList<>(h.reasons());
        reasons.add(HealthReason.TEST_TOO_OLD);
        return new Health(
                h.status(),
                h.retentionPercent(),
                h.uncertaintyPercent(),
                h.word(),
                h.capacityAh(),
                h.capacityUncertaintyAh(),
                h.ratedCapacityAh(),
                h.measuredAt(),
                h.cycles(),
                List.copyOf(reasons),
                h.kind(),
                h.simulated(),
                h.assessedAt(),
                h.assessmentId());
    }
}
