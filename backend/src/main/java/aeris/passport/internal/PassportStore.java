package aeris.passport.internal;

import aeris.evidence.api.Basis;
import aeris.evidence.api.ModelDocument;
import aeris.parts.api.BatteryUnit.EuStatus;
import aeris.passport.domain.BatteryFacts.Document;
import aeris.passport.domain.BatteryFacts.Reading;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** What stands in the database about one battery. The row rules hide what this organisation may not see. */
@Repository
public class PassportStore {
    public record Unit(
            LocalDate madeIn,
            String madeAt,
            String batch,
            LocalDate firstUse,
            EuStatus status,
            List<String> numbers,
            int inspections) {}

    private final JdbcClient jdbc;

    PassportStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public Unit unit(UUID part) {
        return jdbc.sql(
                        """
                        SELECT u.manufactured_month, u.manufactured_place, u.batch_code, u.first_used_on, u.eu_status,
                               ARRAY(SELECT n.value FROM part_identifier n WHERE n.component_instance_id = p.id AND n.scheme = 'MAKER_SERIAL' AND n.status = 'ACTIVE' ORDER BY n.recorded_at),
                               (SELECT count(*) FROM current_evidence e WHERE e.component_instance_id = p.id AND e.kind = 'INSPECTION')
                          FROM component_instance p LEFT JOIN battery_unit u ON u.component_instance_id = p.id WHERE p.id = ?
                        """)
                .param(part)
                .query((row, n) ->
                        new Unit(
                                row.getObject(1, LocalDate.class),
                                row.getString(2),
                                row.getString(3),
                                row.getObject(4, LocalDate.class),
                                row.getString(5) == null
                                        ? null
                                        : EuStatus.valueOf(row.getString(5)),
                                List.of((String[]) row.getArray(6).getArray()),
                                row.getInt(7)))
                .single();
    }

    public Map<String, Reading> newest(UUID part) {
        return readings(part, "DESC");
    }

    public Map<String, Reading> first(UUID part) {
        return readings(part, "ASC");
    }

    /** One value of each property, from the tests that count. A simulated one only when there is no other. */
    private Map<String, Reading> readings(UUID part, String order) {
        Map<String, Reading> readings = new HashMap<>();
        jdbc.sql(
                        """
                        SELECT DISTINCT ON (v.property_code) v.property_code, trim_scale(v.value), p.unit, e.basis, e.observed_at, e.id
                          FROM current_evidence e JOIN evidence_value v ON v.evidence_id = e.id JOIN evidence_property p ON p.code = v.property_code
                         WHERE e.component_instance_id = ?
                         ORDER BY v.property_code, e.basis = 'SIMULATED', e.observed_at %1$s, e.recorded_at %1$s
                        """
                                .formatted(order))
                .param(part)
                .query(row -> {
                    readings.put(
                            row.getString(1),
                            new Reading(
                                    row.getBigDecimal(2),
                                    row.getString(3),
                                    Basis.valueOf(row.getString(4)),
                                    row.getTimestamp(5).toInstant(),
                                    row.getObject(6, UUID.class)));
                });
        return readings;
    }

    /** The documents of the model that can be opened now. */
    public List<Document> documents(UUID model) {
        return jdbc.sql(
                        """
                        SELECT f.id, f.original_name, f.media_type, d.kind FROM model_document d JOIN stored_file f ON f.id = d.file_id
                         WHERE d.component_type_id = ? AND d.removed_at IS NULL AND f.removed_at IS NULL AND f.scan_status = 'CLEAN' ORDER BY d.kind, d.added_at, f.id
                        """)
                .param(model)
                .query((row, n) ->
                        new Document(
                                row.getObject(1, UUID.class),
                                row.getString(2),
                                row.getString(3),
                                ModelDocument.Kind.valueOf(row.getString(4))))
                .list();
    }
}
