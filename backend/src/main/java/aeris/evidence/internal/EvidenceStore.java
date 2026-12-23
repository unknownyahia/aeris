package aeris.evidence.internal;

import aeris.evidence.api.Basis;
import aeris.evidence.api.Evidence;
import aeris.evidence.api.Evidence.Battery;
import aeris.evidence.api.Evidence.FromFile;
import aeris.evidence.api.Evidence.SourceShort;
import aeris.evidence.api.Evidence.Withdrawal;
import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.EvidenceValue;
import aeris.evidence.api.NewEvidence;
import aeris.evidence.api.Place;
import aeris.evidence.api.ProtocolName;
import aeris.evidence.api.StoredFile;
import aeris.evidence.api.Warning;
import aeris.identity.api.OrganisationShort;
import aeris.identity.api.PersonShort;
import aeris.shared.ErrorCode;
import aeris.shared.Portions;
import aeris.shared.Refusal;
import aeris.shared.UuidV7;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/** Writes and reads tests. The database adds the drone and the installation at the time of the test by itself. */
@Repository
public class EvidenceStore {
    private static final String TEST =
            """
            SELECT e.id, e.component_instance_id, e.kind, e.basis, e.place, e.observed_at, e.recorded_at, e.drone_id,
                   s.id AS source_id, s.name AS source_name, s.kind AS source_kind, e.protocol_code, e.protocol_version, e.note, e.warnings,
                   e.corrects_evidence_id, e.correction_reason, (SELECT c.id FROM evidence c WHERE c.corrects_evidence_id = e.id) AS corrected_by,
                   w.reason AS withdrawn_reason, w.withdrawn_at, b.id AS withdrawn_by, b.display_name AS withdrawn_name, r.id AS moved_id, r.public_code AS moved_code,
                   e.organisation_id, organisation_name(e.organisation_id) AS organisation, p.id AS person_id, p.display_name AS person,
                   (SELECT coalesce(jsonb_agg(jsonb_build_object('property', v.property_code, 'value', trim_scale(v.value), 'unit', d.unit, 'uncertainty', trim_scale(v.uncertainty)) ORDER BY v.property_code), '[]')
                      FROM evidence_value v JOIN evidence_property d ON d.code = v.property_code WHERE v.evidence_id = e.id)::text AS numbers,
                   o.id AS import_id, o.name AS import_file, o.row_number AS import_row
              FROM evidence e JOIN evidence_source s ON s.id = e.source_id LEFT JOIN person p ON p.id = e.recorded_by
              LEFT JOIN evidence_withdrawal w ON w.evidence_id = e.id LEFT JOIN person b ON b.id = w.withdrawn_by
              LEFT JOIN evidence m ON m.id = w.moved_to_evidence_id LEFT JOIN component_instance r ON r.id = m.component_instance_id
              LEFT JOIN LATERAL (SELECT i.id, f.original_name AS name, x.row_number FROM evidence_import x JOIN import_batch i ON i.id = x.import_batch_id
                                   JOIN stored_file f ON f.id = i.file_id WHERE x.evidence_id = e.id) o ON true
            """;
    private final JdbcClient jdbc;
    private final ObjectMapper json;

    EvidenceStore(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /** What the writer has decided about a new test. */
    public record Decided(
            UUID id,
            UUID part,
            Basis basis,
            Set<Warning> warnings,
            String key,
            String requestSha256,
            UUID corrects,
            String correctionReason) {}

    public record New(NewEvidence test, Decided decided) {}

    /** So many at once. A question with ten thousand tests would be too long for the time that one may take. */
    private static final int AT_ONCE = 1000;

    private record TestRow(
            UUID id,
            UUID part,
            EvidenceKind kind,
            Basis basis,
            Place place,
            Instant observed,
            UUID source,
            String protocol,
            String version,
            String note,
            List<String> warnings,
            UUID corrects,
            String reason,
            String external,
            String key,
            String sha) {}

    private record ValueRow(UUID test, String property, BigDecimal value, BigDecimal uncertainty) {}

    public void insert(List<New> tests, UUID organisation, UUID person) {
        for (List<New> some : Portions.of(tests, AT_ONCE)) {
            jdbc.sql(
                            """
                            INSERT INTO evidence (id, component_instance_id, kind, basis, place, observed_at, organisation_id, source_id, protocol_code,
                                                  protocol_version, note, warnings, corrects_evidence_id, correction_reason, recorded_by, external_key,
                                                  idempotency_key, request_sha256)
                            SELECT t.id, t.part, t.kind, t.basis, t.place, least(t.observed, now()), :organisation, t.source, t.protocol, t.version,
                                   nullif(btrim(t.note), ''), t.warnings, t.corrects, t.reason, :person, t.external, t.key, t.sha
                              FROM jsonb_to_recordset(CAST(:tests AS jsonb)) AS t(id uuid, part uuid, kind text, basis text, place text, observed timestamptz,
                                   source uuid, protocol text, version text, note text, warnings text[], corrects uuid, reason text, external text, key text, sha text)
                            """)
                    .param("tests", json.writeValueAsString(some.stream().map(this::row).toList()))
                    .param("organisation", organisation)
                    .param("person", person)
                    .update();
            List<ValueRow> values =
                    some.stream()
                            .flatMap(t ->
                                    t.test().values().stream()
                                            .map(v ->
                                                    new ValueRow(
                                                            t.decided().id(),
                                                            v.property(),
                                                            v.value(),
                                                            v.uncertainty())))
                            .toList();
            jdbc.sql(
                            """
                            INSERT INTO evidence_value (evidence_id, property_code, value, uncertainty) SELECT v.test, v.property, v.value, v.uncertainty
                              FROM jsonb_to_recordset(CAST(? AS jsonb)) AS v(test uuid, property text, value numeric, uncertainty numeric)
                            """)
                    .param(json.writeValueAsString(values))
                    .update();
            for (New one : some)
                if (one.test().fileIds() != null && !one.test().fileIds().isEmpty())
                    attach(one.decided().id(), Set.copyOf(one.test().fileIds()));
        }
    }

    private TestRow row(New one) {
        NewEvidence test = one.test();
        Decided decided = one.decided();
        ProtocolName protocol = test.protocol();
        return new TestRow(
                decided.id(),
                decided.part(),
                test.kind(),
                decided.basis(),
                test.place(),
                test.observedAt(),
                test.sourceId(),
                protocol == null ? null : protocol.code(),
                protocol == null ? null : protocol.version(),
                test.note(),
                decided.warnings().stream().map(Enum::name).sorted().toList(),
                decided.corrects(),
                decided.correctionReason(),
                test.externalKey(),
                decided.key(),
                decided.requestSha256());
    }

    private void attach(UUID test, Set<UUID> files) {
        int attached =
                jdbc.sql(
                                """
                                INSERT INTO evidence_file (evidence_id, file_id, role)
                                SELECT ?, id, CASE WHEN media_type LIKE 'image/%' THEN 'PHOTO' WHEN media_type = 'application/pdf' THEN 'TEST_REPORT' ELSE 'LOG' END
                                  FROM stored_file WHERE id = ANY (?) AND organisation_id = app_organisation() AND removed_at IS NULL AND scan_status <> 'BLOCKED'
                                """)
                        .params(test, files.toArray(UUID[]::new))
                        .update();
        if (attached != files.size())
            throw Refusal.of(
                    ErrorCode.NOT_FOUND,
                    "fileIds",
                    "One of these files does not exist any more, or the virus check stopped it. Upload it again.");
    }

    /** A test that was stored before, and the fingerprint of the request it came with. */
    public record Earlier(UUID id, String requestSha256) {}

    /** The test that came without a person and with this key, for a device that asks a second time. */
    public Optional<Earlier> earlier(String key) {
        return jdbc.sql(
                        "SELECT id, request_sha256 FROM evidence WHERE organisation_id = app_organisation() AND recorded_by IS NULL AND idempotency_key = ?")
                .param(key)
                .query((row, n) -> new Earlier(row.getObject(1, UUID.class), row.getString(2)))
                .optional();
    }

    public Evidence get(UUID id) {
        return complete(jdbc.sql(TEST + " WHERE e.id = ?").param(id).query(this::test).list())
                .stream()
                .findFirst()
                .orElseThrow(() -> Refusal.notFound("This test"));
    }

    /**
     * The tests of a part, the newest first. `before` and `beforeId` continue after the last one of a page. Without
     * `kinds`, all of them.
     */
    public List<Evidence> ofPart(
            UUID part, Set<EvidenceKind> kinds, Instant before, UUID beforeId, int limit) {
        return complete(
                jdbc.sql(
                                TEST
                                        + """
                                         WHERE e.component_instance_id = :part AND (CAST(:kinds AS text[]) IS NULL OR e.kind = ANY (CAST(:kinds AS text[])))
                                           AND (CAST(:before AS timestamptz) IS NULL OR (e.observed_at, e.id) < (:before, CAST(:id AS uuid)))
                                         ORDER BY e.observed_at DESC, e.id DESC LIMIT :limit
                                        """)
                        .param("part", part)
                        .param(
                                "kinds",
                                kinds.isEmpty()
                                        ? null
                                        : kinds.stream().map(Enum::name).toArray(String[]::new))
                        .param("before", before == null ? null : Timestamp.from(before))
                        .param("id", beforeId)
                        .param("limit", limit)
                        .query(this::test)
                        .list());
    }

    private Evidence test(ResultSet row, int n) throws SQLException {
        UUID person = row.getObject("person_id", UUID.class);
        String protocol = row.getString("protocol_code");
        return new Evidence(
                row.getObject("id", UUID.class),
                row.getObject("component_instance_id", UUID.class),
                EvidenceKind.valueOf(row.getString("kind")),
                Basis.valueOf(row.getString("basis")),
                Place.valueOf(row.getString("place")),
                row.getTimestamp("observed_at").toInstant(),
                row.getTimestamp("recorded_at").toInstant(),
                row.getObject("drone_id", UUID.class),
                new SourceShort(
                        row.getObject("source_id", UUID.class),
                        row.getString("source_name"),
                        row.getString("source_kind")),
                protocol == null
                        ? null
                        : new ProtocolName(protocol, row.getString("protocol_version")),
                json.readValue(
                        row.getString("numbers"), new TypeReference<List<EvidenceValue>>() {}),
                List.of(),
                row.getString("note"),
                Arrays.stream((String[]) row.getArray("warnings").getArray())
                        .map(Warning::valueOf)
                        .toList(),
                row.getObject("import_id") == null
                        ? null
                        : new FromFile(
                                row.getObject("import_id", UUID.class),
                                row.getString("import_file"),
                                row.getInt("import_row")),
                row.getObject("corrects_evidence_id", UUID.class),
                row.getObject("corrected_by", UUID.class),
                row.getString("correction_reason"),
                withdrawal(row),
                new OrganisationShort(
                        row.getObject("organisation_id", UUID.class),
                        row.getString("organisation")),
                person == null ? null : new PersonShort(person, row.getString("person")));
    }

    private static Withdrawal withdrawal(ResultSet row) throws SQLException {
        if (row.getString("withdrawn_reason") == null) return null;
        UUID person = row.getObject("withdrawn_by", UUID.class);
        UUID moved = row.getObject("moved_id", UUID.class);
        return new Withdrawal(
                row.getString("withdrawn_reason"),
                row.getTimestamp("withdrawn_at").toInstant(),
                person == null ? null : new PersonShort(person, row.getString("withdrawn_name")),
                moved == null ? null : new Battery(moved, row.getString("moved_code")));
    }

    /** A test that should never have been here, and the part where it stands. */
    public record Wrong(UUID test, UUID part) {}

    /** @param moved where the test stands now, only for a single one */
    public void withdraw(List<Wrong> tests, String reason, UUID moved, UUID person) {
        record Row(UUID id, UUID test, UUID part) {}
        for (List<Wrong> some : Portions.of(tests, AT_ONCE))
            jdbc.sql(
                            """
                            INSERT INTO evidence_withdrawal (id, evidence_id, component_instance_id, reason, moved_to_evidence_id, organisation_id, withdrawn_by)
                            SELECT r.id, r.test, r.part, ?, ?, app_organisation(), ? FROM jsonb_to_recordset(CAST(? AS jsonb)) AS r(id uuid, test uuid, part uuid)
                            """)
                    .params(
                            Arrays.asList(
                                    reason,
                                    moved,
                                    person,
                                    json.writeValueAsString(
                                            some.stream()
                                                    .map(w ->
                                                            new Row(
                                                                    UuidV7.generate(),
                                                                    w.test(),
                                                                    w.part()))
                                                    .toList())))
                    .update();
    }

    /** Adds the files with one more question for the whole page, not one per test. Reports stand before photos. */
    private List<Evidence> complete(List<Evidence> tests) {
        if (tests.isEmpty()) return tests;
        Map<UUID, List<StoredFile>> files =
                files(tests.stream().map(Evidence::id).collect(Collectors.toSet()));
        return tests.stream()
                .map(t -> files.containsKey(t.id()) ? with(t, files.get(t.id())) : t)
                .toList();
    }

    private Map<UUID, List<StoredFile>> files(Collection<UUID> tests) {
        Map<UUID, List<StoredFile>> found = new HashMap<>();
        jdbc.sql(
                        """
                        SELECT x.evidence_id, f.id, f.original_name, f.media_type, f.size_bytes, f.sha256, f.scan_status, f.uploaded_at
                          FROM evidence_file x JOIN stored_file f ON f.id = x.file_id
                         WHERE x.evidence_id = ANY (?) ORDER BY f.media_type LIKE 'image/%', f.uploaded_at, f.id
                        """)
                .param(tests.toArray(UUID[]::new))
                .query(row -> {
                    found.computeIfAbsent(row.getObject(1, UUID.class), id -> new ArrayList<>())
                            .add(FileRows.file(row));
                });
        return found;
    }

    private static Evidence with(Evidence t, List<StoredFile> files) {
        return new Evidence(
                t.id(),
                t.partId(),
                t.kind(),
                t.basis(),
                t.place(),
                t.observedAt(),
                t.recordedAt(),
                t.droneId(),
                t.source(),
                t.protocol(),
                t.values(),
                files,
                t.note(),
                t.warnings(),
                t.fromFile(),
                t.corrects(),
                t.correctedBy(),
                t.correctionReason(),
                t.withdrawn(),
                t.organisation(),
                t.person());
    }
}
