package aeris.evidence.internal;

import aeris.evidence.api.Evidence.SourceShort;
import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.Import;
import aeris.evidence.api.Import.Battery;
import aeris.evidence.api.Import.Dates;
import aeris.evidence.api.Import.Decimal;
import aeris.evidence.api.Import.Reading;
import aeris.evidence.api.Import.Status;
import aeris.evidence.api.Import.TakenBack;
import aeris.evidence.api.ProtocolName;
import aeris.identity.api.PersonShort;
import aeris.shared.ErrorCode;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.databind.ObjectMapper;

/** Files with many tests. Only what a person said about them is stored, and after the confirmation what came out of them. */
@Repository
public class ImportStore {
    private static final String IMPORT =
            """
            SELECT b.id, b.status, b.file_id, f.original_name, s.id AS source_id, s.name AS source_name, s.kind AS source_kind, b.protocol_code, b.protocol_version,
                   b.adapter, b.adapter_version, b.time_zone, b.decimal_sign, b.date_order, trim_scale(b.capacity_uncertainty_ah) AS uncertainty,
                   b.rows_read, b.rows_added, b.rows_already_known, b.rows_refused, b.started_at, w.id AS started_by, w.display_name AS started_name,
                   b.finished_at, d.id AS finished_by, d.display_name AS finished_name, b.taken_back_at, t.id AS taken_by, t.display_name AS taken_name, b.taken_back_reason,
                   (SELECT count(DISTINCT e.component_instance_id) FROM evidence_import x JOIN evidence e ON e.id = x.evidence_id WHERE x.import_batch_id = b.id) AS batteries,
                   CASE WHEN b.status = 'TAKEN_BACK' THEN (SELECT count(*) FROM evidence_import x WHERE x.import_batch_id = b.id AND x.evidence_id NOT IN (SELECT tests_gone_with_a_file())) END AS kept
              FROM import_batch b JOIN stored_file f ON f.id = b.file_id LEFT JOIN evidence_source s ON s.id = b.source_id JOIN person w ON w.id = b.started_by
              LEFT JOIN person d ON d.id = b.finished_by LEFT JOIN person t ON t.id = b.taken_back_by
            """;

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    ImportStore(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    public Optional<Import> find(UUID id) {
        return jdbc.sql(IMPORT + " WHERE b.id = ?").param(id).query(ImportStore::read).optional();
    }

    /** After a large file, the database counts its rows at once. Otherwise it is slow for a minute, as if they were not there. */
    public void countAnew(int rows) {
        if (rows >= MANY) jdbc.sql("SELECT 1 FROM count_anew()").query(Integer.class).optional();
    }

    private static final int MANY = 500;

    /**
     * From here on, nobody else adds this file or takes it back. Its thousands of tests are sealed in one step at the end,
     * and on a slow computer that takes longer than the 30 seconds that any other question gets.
     */
    public Optional<Import> lock(UUID id) {
        jdbc.sql("SELECT set_config('statement_timeout', '90s', true)")
                .query(String.class)
                .single();
        return jdbc.sql(IMPORT + " WHERE b.id = ? FOR NO KEY UPDATE OF b")
                .param(id)
                .query(ImportStore::read)
                .optional();
    }

    /** The newest first. `before` and `beforeId` continue after the last one of a page. */
    public List<Import> all(Instant before, UUID beforeId, int limit) {
        return jdbc.sql(
                        IMPORT
                                + """
                                 WHERE CAST(:before AS timestamptz) IS NULL OR (b.started_at, b.id) < (:before, CAST(:id AS uuid))
                                 ORDER BY b.started_at DESC, b.id DESC LIMIT :limit
                                """)
                .param("before", before == null ? null : Timestamp.from(before))
                .param("id", beforeId)
                .param("limit", limit)
                .query(ImportStore::read)
                .list();
    }

    private static Import read(ResultSet row, int n) throws SQLException {
        String zone = row.getString("time_zone");
        String decimal = row.getString("decimal_sign");
        String dates = row.getString("date_order");
        String protocol = row.getString("protocol_code");
        Timestamp finished = row.getTimestamp("finished_at");
        Timestamp taken = row.getTimestamp("taken_back_at");
        return new Import(
                row.getObject("id", UUID.class),
                Status.valueOf(row.getString("status")),
                row.getObject("file_id", UUID.class),
                row.getString("original_name"),
                row.getObject("source_id") == null
                        ? null
                        : new SourceShort(
                                row.getObject("source_id", UUID.class),
                                row.getString("source_name"),
                                row.getString("source_kind")),
                protocol == null
                        ? null
                        : new ProtocolName(protocol, row.getString("protocol_version")),
                row.getString("adapter"),
                row.getString("adapter_version"),
                new Reading(
                        zone == null ? null : ZoneId.of(zone),
                        decimal == null ? null : Decimal.valueOf(decimal),
                        dates == null ? null : Dates.valueOf(dates),
                        row.getBigDecimal("uncertainty")),
                row.getInt("rows_read"),
                row.getInt("rows_added"),
                row.getInt("rows_already_known"),
                row.getInt("rows_refused"),
                row.getInt("batteries"),
                false,
                List.of(),
                List.of(),
                List.of(),
                null,
                row.getTimestamp("started_at").toInstant(),
                person(row, "started"),
                finished == null ? null : finished.toInstant(),
                finished == null ? null : person(row, "finished"),
                taken == null
                        ? null
                        : new TakenBack(
                                taken.toInstant(),
                                person(row, "taken"),
                                row.getString("taken_back_reason"),
                                row.getInt("kept")));
    }

    private static PersonShort person(ResultSet row, String who) throws SQLException {
        return new PersonShort(
                row.getObject(who + "_by", UUID.class), row.getString(who + "_name"));
    }

    /** Which file to read, and what a person said about it. */
    public record File(
            UUID id,
            UUID content,
            UUID source,
            ProtocolName protocol,
            String adapter,
            String adapterVersion,
            Reading reading) {
        public static File of(Import one) {
            return new File(
                    one.id(),
                    one.fileId(),
                    one.source() == null ? null : one.source().id(),
                    one.protocol(),
                    one.adapter(),
                    one.adapterVersion(),
                    one.reading());
        }
    }

    public void insert(File one) {
        Reading how = one.reading();
        jdbc.sql(
                        """
                        INSERT INTO import_batch (id, organisation_id, source_id, file_id, adapter, adapter_version, protocol_code, protocol_version, time_zone, decimal_sign,
                                                  date_order, capacity_uncertainty_ah, started_by)
                        VALUES (?, app_organisation(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, app_person())
                        """)
                .params(
                        Arrays.asList(
                                one.id(),
                                one.source(),
                                one.content(),
                                one.adapter(),
                                one.adapterVersion(),
                                one.protocol() == null ? null : one.protocol().code(),
                                one.protocol() == null ? null : one.protocol().version(),
                                how.timeZone() == null ? null : how.timeZone().getId(),
                                how.decimal() == null ? null : how.decimal().name(),
                                how.dates() == null ? null : how.dates().name(),
                                how.uncertaintyAh()))
                .update();
    }

    /** One battery, one kind of test, one minute: that is one test, whoever wrote it down. */
    public record Key(UUID part, EvidenceKind kind, Instant minute) {
        public static Key of(UUID part, EvidenceKind kind, Instant at) {
            return new Key(part, kind, at.truncatedTo(ChronoUnit.MINUTES));
        }
    }

    /**
     * @param value the capacity or the resistance
     * @param counts nobody has put it right or taken it back
     * @param takenBack why it does not count any more, when somebody took it back
     */
    public record Known(UUID id, BigDecimal value, boolean counts, String takenBack) {}

    /** The tests of these batteries that this device has made already, however they came in. The newest version comes last. */
    public Map<Key, List<Known>> known(UUID source, Collection<UUID> parts) {
        Map<Key, List<Known>> found = new HashMap<>();
        jdbc.sql(
                        """
                        SELECT e.component_instance_id, e.kind, e.observed_at, e.id, v.value, w.reason,
                               w.id IS NULL AND NOT EXISTS (SELECT 1 FROM evidence c WHERE c.corrects_evidence_id = e.id)
                          FROM evidence e JOIN evidence_value v ON v.evidence_id = e.id
                               AND v.property_code = CASE e.kind WHEN 'CAPACITY_TEST' THEN 'DISCHARGE_CAPACITY' ELSE 'PACK_RESISTANCE' END
                          LEFT JOIN evidence_withdrawal w ON w.evidence_id = e.id
                         WHERE e.source_id = ? AND e.component_instance_id = ANY (?) AND e.kind IN ('CAPACITY_TEST', 'RESISTANCE_TEST')
                           AND e.id NOT IN (SELECT tests_gone_with_a_file()) ORDER BY e.recorded_at, e.id
                        """)
                .params(source, parts.toArray(UUID[]::new))
                .query(row -> {
                    found.computeIfAbsent(
                                    Key.of(
                                            row.getObject(1, UUID.class),
                                            EvidenceKind.valueOf(row.getString(2)),
                                            row.getTimestamp(3).toInstant()),
                                    key -> new ArrayList<>())
                            .add(
                                    new Known(
                                            row.getObject(4, UUID.class),
                                            row.getBigDecimal(5),
                                            row.getBoolean(7),
                                            row.getString(6)));
                });
        return found;
    }

    /** A row that gave a test, or a row that was refused. */
    public record Added(int row, UUID test) {}

    public record Refused(int row, ErrorCode code, String detail) {}

    public void finish(UUID id, int read, int known, List<Added> added, List<Refused> refused) {
        jdbc.sql(
                        """
                        INSERT INTO evidence_import (evidence_id, import_batch_id, row_number)
                        SELECT r.test, ?, r.row FROM jsonb_to_recordset(CAST(? AS jsonb)) AS r(test uuid, row integer)
                        """)
                .params(id, json.writeValueAsString(added))
                .update();
        if (!refused.isEmpty())
            jdbc.sql(
                            """
                            INSERT INTO import_refusal (import_batch_id, row_number, code, detail)
                            SELECT ?, r.row, r.code, r.detail FROM jsonb_to_recordset(CAST(? AS jsonb)) AS r(row integer, code text, detail text)
                            """)
                    .params(id, json.writeValueAsString(refused))
                    .update();
        jdbc.sql(
                        """
                        UPDATE import_batch SET status = 'DONE', rows_read = ?, rows_added = ?, rows_already_known = ?, rows_refused = ?,
                               finished_at = clock_timestamp(), finished_by = app_person() WHERE id = ?
                        """)
                .params(read, added.size(), known, refused.size(), id)
                .update();
    }

    /** The tests that came from this file, by their row. */
    public Map<Integer, FromRow> added(UUID id) {
        Map<Integer, FromRow> found = new HashMap<>();
        jdbc.sql(
                        """
                        SELECT x.row_number, x.evidence_id, p.id, p.public_code FROM evidence_import x JOIN evidence e ON e.id = x.evidence_id
                          JOIN component_instance p ON p.id = e.component_instance_id WHERE x.import_batch_id = ?
                        """)
                .param(id)
                .query(row -> {
                    found.put(
                            row.getInt(1),
                            new FromRow(
                                    row.getObject(2, UUID.class),
                                    new Battery(row.getObject(3, UUID.class), row.getString(4))));
                });
        return found;
    }

    public record FromRow(UUID test, Battery part) {}

    public Map<Integer, Refused> refused(UUID id) {
        Map<Integer, Refused> found = new HashMap<>();
        jdbc.sql("SELECT row_number, code, detail FROM import_refusal WHERE import_batch_id = ?")
                .param(id)
                .query(row -> {
                    found.put(
                            row.getInt(1),
                            new Refused(
                                    row.getInt(1),
                                    ErrorCode.valueOf(row.getString(2)),
                                    row.getString(3)));
                });
        return found;
    }

    /** The parts of a file to which this organisation may still say something. One that was sold keeps its tests. */
    public List<UUID> parts(UUID id) {
        return jdbc.sql(
                        """
                        SELECT DISTINCT e.component_instance_id FROM evidence_import x JOIN evidence e ON e.id = x.evidence_id
                         WHERE x.import_batch_id = ? AND e.component_instance_id IN (SELECT my_testable_parts())
                        """)
                .param(id)
                .query(UUID.class)
                .list();
    }

    /** Tests of this file that nobody has put right or taken back. */
    public List<EvidenceStore.Wrong> stillCounting(UUID id, Collection<UUID> parts) {
        return jdbc.sql(
                        """
                        SELECT e.id, e.component_instance_id FROM evidence_import x JOIN current_evidence e ON e.id = x.evidence_id
                         WHERE x.import_batch_id = ? AND e.component_instance_id = ANY (?)
                        """)
                .params(id, parts.toArray(UUID[]::new))
                .query((row, n) ->
                        new EvidenceStore.Wrong(
                                row.getObject(1, UUID.class), row.getObject(2, UUID.class)))
                .list();
    }

    /** Comes before the tests themselves are taken back. So it is visible later which of them went with the file. */
    public void takeBack(UUID id, String reason) {
        jdbc.sql(
                        """
                        UPDATE import_batch SET status = 'TAKEN_BACK', taken_back_at = clock_timestamp(), taken_back_by = app_person(), taken_back_reason = ? WHERE id = ?
                        """)
                .params(reason, id)
                .update();
    }
}
