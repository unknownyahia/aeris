package aeris.evidence.internal;

import aeris.evidence.api.Basis;
import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.EvidenceValue;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/** The tests of a period with everything that stands next to them, for a table. */
@Repository
public class TestLines {
    /**
     * @param correctedBy the test that took its place
     * @param takenBack why nobody counts it any more
     */
    public record TestLine(
            UUID id,
            Instant observedAt,
            String part,
            String serialNumber,
            String model,
            EvidenceKind kind,
            Basis basis,
            String drone,
            String device,
            String protocol,
            String person,
            String organisation,
            String note,
            UUID correctedBy,
            String takenBack,
            List<EvidenceValue> values) {}

    /** The names of all values that a test can hold, in the order of the table that has them. */
    public record Property(String code, String name, String unit) {}

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    TestLines(JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /** Without flights: there can be thousands, and nobody has tested anything there. */
    public List<TestLine> between(Instant from, Instant until, int limit) {
        return jdbc.sql(
                        """
                        SELECT e.id, e.observed_at, p.public_code, p.serial_number, t.name, e.kind, e.basis, d.public_code AS drone, s.name AS device,
                               e.protocol_code || ' ' || e.protocol_version AS protocol, w.display_name, organisation_name(e.organisation_id) AS organisation, e.note,
                               (SELECT c.id FROM evidence c WHERE c.corrects_evidence_id = e.id) AS corrected_by, x.reason,
                               (SELECT coalesce(jsonb_agg(jsonb_build_object('property', v.property_code, 'value', trim_scale(v.value), 'unit', y.unit, 'uncertainty', trim_scale(v.uncertainty))), '[]')
                                  FROM evidence_value v JOIN evidence_property y ON y.code = v.property_code WHERE v.evidence_id = e.id)::text AS numbers
                          FROM evidence e JOIN component_instance p ON p.id = e.component_instance_id JOIN component_type t ON t.id = p.component_type_id
                          JOIN evidence_source s ON s.id = e.source_id LEFT JOIN drone d ON d.id = e.drone_id LEFT JOIN person w ON w.id = e.recorded_by
                          LEFT JOIN evidence_withdrawal x ON x.evidence_id = e.id
                         WHERE e.observed_at >= ? AND e.observed_at < ? AND e.kind <> 'FLIGHT_SUMMARY' ORDER BY e.observed_at, e.id LIMIT ?
                        """)
                .params(Timestamp.from(from), Timestamp.from(until), limit)
                .query((row, n) ->
                        new TestLine(
                                row.getObject("id", UUID.class),
                                row.getTimestamp("observed_at").toInstant(),
                                row.getString("public_code"),
                                row.getString("serial_number"),
                                row.getString("name"),
                                EvidenceKind.valueOf(row.getString("kind")),
                                Basis.valueOf(row.getString("basis")),
                                row.getString("drone"),
                                row.getString("device"),
                                row.getString("protocol"),
                                row.getString("display_name"),
                                row.getString("organisation"),
                                row.getString("note"),
                                row.getObject("corrected_by", UUID.class),
                                row.getString("reason"),
                                json.readValue(
                                        row.getString("numbers"),
                                        new TypeReference<List<EvidenceValue>>() {})))
                .list();
    }

    public List<Property> properties() {
        return jdbc.sql("SELECT code, name, unit FROM evidence_property ORDER BY code")
                .query(Property.class)
                .list();
    }
}
