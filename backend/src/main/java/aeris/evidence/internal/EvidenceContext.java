package aeris.evidence.internal;

import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.NewEvidence;
import aeris.evidence.api.ProtocolName;
import aeris.evidence.domain.EvidenceCheck.Before;
import aeris.evidence.domain.Property;
import aeris.evidence.domain.Protocol;
import aeris.evidence.domain.Source;
import aeris.shared.Days;
import aeris.shared.UuidV7;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

/** Reads what the check needs to know. */
@Repository
public class EvidenceContext {
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    EvidenceContext(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public Instant now() {
        return jdbc.sql("SELECT now()").query(Timestamp.class).single().toInstant();
    }

    public Optional<Source> source(UUID id) {
        return jdbc.sql(
                        "SELECT id, kind, name, calibrated_until, active, organisation_id = app_organisation() FROM evidence_source WHERE id = ?")
                .param(id)
                .query((row, n) ->
                        new Source(
                                row.getObject(1, UUID.class),
                                Source.Kind.valueOf(row.getString(2)),
                                row.getString(3),
                                row.getObject(4, LocalDate.class),
                                row.getBoolean(5),
                                row.getBoolean(6)))
                .optional();
    }

    /** Has this source sent the record with this number before? */
    public boolean known(UUID source, String externalKey) {
        return externalKey != null
                && jdbc.sql(
                                "SELECT EXISTS (SELECT 1 FROM evidence WHERE source_id = ? AND external_key = ?)")
                        .params(source, externalKey)
                        .query(Boolean.class)
                        .single();
    }

    /** What a person sees needs no device. Without a source, it comes from the eyes of the organisation. */
    public NewEvidence seen(NewEvidence test) {
        return test.sourceId() == null && test.kind() == EvidenceKind.INSPECTION
                ? test.from(eyes())
                : test;
    }

    /** The first source for what people see is added by itself, so nobody has to set it up. */
    private UUID eyes() {
        jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended('eyes ' || app_organisation(), 0))")
                .query((row, n) -> 0)
                .single();
        return jdbc.sql(
                        """
                        SELECT id FROM evidence_source WHERE organisation_id = app_organisation() AND kind = 'PERSON' AND active
                         ORDER BY created_at, id LIMIT 1
                        """)
                .query(UUID.class)
                .optional()
                .orElseGet(() -> {
                    UUID id = UuidV7.generate();
                    jdbc.sql(
                                    "INSERT INTO evidence_source (id, organisation_id, kind, name) VALUES (?, app_organisation(), 'PERSON', 'By eye')")
                            .param(id)
                            .update();
                    return id;
                });
    }

    /** The source of the simulator. Every organisation has one, from its first simulated flight on. */
    public UUID simulator() {
        jdbc.sql(
                        """
                        INSERT INTO evidence_source (id, organisation_id, kind, name) VALUES (?, app_organisation(), 'SIMULATOR', 'Simulated flights')
                        ON CONFLICT (organisation_id) WHERE kind = 'SIMULATOR' DO NOTHING
                        """)
                .param(UuidV7.generate())
                .update();
        return jdbc.sql(
                        "SELECT id FROM evidence_source WHERE organisation_id = app_organisation() AND kind = 'SIMULATOR'")
                .query(UUID.class)
                .single();
    }

    /** The protocol with the status that it has for this organisation. */
    public Optional<Protocol> protocol(ProtocolName name) {
        return jdbc.sql(
                        """
                        SELECT p.code, p.version,
                               CASE WHEN p.status = 'DRAFT' AND a.reviewed_on IS NOT NULL THEN 'ACTIVE' ELSE p.status END, p.body::text
                          FROM test_protocol p LEFT JOIN protocol_activation a
                               ON a.protocol_code = p.code AND a.protocol_version = p.version AND a.organisation_id = app_organisation()
                         WHERE p.code = ? AND p.version = ?
                        """)
                .params(name.code(), name.version())
                .query((row, n) ->
                        new Protocol(
                                row.getString(1),
                                row.getString(2),
                                Protocol.Status.valueOf(row.getString(3)),
                                json.readValue(row.getString(4), Protocol.Body.class)))
                .optional();
    }

    public Map<String, Property> properties() {
        return jdbc
                .sql(
                        "SELECT code, name, unit, minimum, maximum, component_category FROM evidence_property")
                .query((row, n) ->
                        new Property(
                                row.getString(1),
                                row.getString(2),
                                row.getString(3),
                                row.getBigDecimal(4),
                                row.getBigDecimal(5),
                                row.getString(6)))
                .list()
                .stream()
                .collect(Collectors.toMap(Property::code, Function.identity()));
    }

    /**
     * What is known from before each of these tests: the last capacity, the last number of cycles, and whether there is
     * one of the same kind on that day.
     *
     * @param except a test that gets corrected, so it does not count
     */
    public List<Before> before(List<UUID> parts, List<NewEvidence> tests, UUID except) {
        String last =
                """
                LEFT JOIN LATERAL (SELECT v.value, v.uncertainty, e.observed_at FROM current_evidence e JOIN evidence_value v ON v.evidence_id = e.id
                                    WHERE e.component_instance_id = t.part AND v.property_code = '%s' AND e.observed_at < t.moment
                                      AND e.basis IN ('MEASURED', 'SIMULATED') AND e.id IS DISTINCT FROM CAST(:except AS uuid)
                                    ORDER BY e.observed_at DESC LIMIT 1) %s ON true
                """;
        List<LocalDate> days = tests.stream().map(t -> Days.of(t.observedAt())).toList();
        return jdbc.sql(
                        """
                        SELECT c.value, c.uncertainty, c.observed_at, y.value, y.observed_at,
                               EXISTS (SELECT 1 FROM current_evidence e WHERE e.component_instance_id = t.part AND e.kind = t.kind AND e.observed_at >= t.day
                                          AND e.observed_at < t.next_day AND e.id IS DISTINCT FROM CAST(:except AS uuid))
                          FROM unnest(CAST(:parts AS uuid[]), CAST(:kinds AS text[]), CAST(:moments AS timestamptz[]), CAST(:days AS timestamptz[]),
                                      CAST(:next AS timestamptz[])) WITH ORDINALITY AS t(part, kind, moment, day, next_day, n)
                        """
                                + last.formatted("DISCHARGE_CAPACITY", "c")
                                + last.formatted("CYCLE_COUNT", "y")
                                + " ORDER BY t.n")
                .param("parts", parts.toArray(UUID[]::new))
                .param("kinds", tests.stream().map(t -> t.kind().name()).toArray(String[]::new))
                .param(
                        "moments",
                        tests.stream().map(t -> t.observedAt().toString()).toArray(String[]::new))
                .param("days", days.stream().map(EvidenceContext::begin).toArray(String[]::new))
                .param("next", days.stream().map(d -> begin(d.plusDays(1))).toArray(String[]::new))
                .param("except", except)
                .query((row, n) ->
                        new Before(
                                row.getBigDecimal(1),
                                row.getBigDecimal(2),
                                instant(row.getTimestamp(3)),
                                row.getBigDecimal(4),
                                instant(row.getTimestamp(5)),
                                row.getBoolean(6)))
                .list();
    }

    private static String begin(LocalDate day) {
        return day.atStartOfDay(Days.ZONE).toInstant().toString();
    }

    private static Instant instant(Timestamp moment) {
        return moment == null ? null : moment.toInstant();
    }

    /** In a demo organisation nothing is real, so everything there is marked as simulated. */
    public boolean demo() {
        return jdbc.sql("SELECT demo FROM organisation WHERE id = app_organisation()")
                .query(Boolean.class)
                .single();
    }
}
