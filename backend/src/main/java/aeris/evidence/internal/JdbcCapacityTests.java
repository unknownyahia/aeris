package aeris.evidence.internal;

import aeris.evidence.api.Basis;
import aeris.evidence.api.CapacityTest;
import aeris.evidence.api.CapacityTests;
import aeris.evidence.api.EvidenceValue;
import aeris.evidence.api.ProtocolName;
import aeris.evidence.domain.Protocol;
import aeris.shared.Refusal;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Repository
class JdbcCapacityTests implements CapacityTests {
    private final JdbcClient jdbc;
    private final EvidenceContext context;
    private final ObjectMapper json;

    JdbcCapacityTests(JdbcClient jdbc, EvidenceContext context, ObjectMapper json) {
        this.jdbc = jdbc;
        this.context = context;
        this.json = json;
    }

    private record Row(CapacityTest test, List<EvidenceValue> values) {}

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public List<CapacityTest> get(List<UUID> evidenceIds) {
        List<Row> rows =
                jdbc.sql(
                                """
                                SELECT e.component_instance_id, e.observed_at, e.basis, e.protocol_code, e.protocol_version,
                                       NOT 'CALIBRATION_ENDED' = ANY (e.warnings), trim_scale(m.rated_capacity_ah),
                                       (SELECT jsonb_agg(jsonb_build_object('property', v.property_code, 'value', trim_scale(v.value), 'unit', d.unit, 'uncertainty', trim_scale(v.uncertainty)))
                                          FROM evidence_value v JOIN evidence_property d ON d.code = v.property_code WHERE v.evidence_id = e.id)::text,
                                       protocol_was_trusted(e.id), e.id
                                  FROM unnest(CAST(? AS uuid[])) WITH ORDINALITY AS asked(id, n) JOIN evidence e ON e.id = asked.id
                                  JOIN component_instance p ON p.id = e.component_instance_id
                                  LEFT JOIN battery_model m ON m.component_type_id = p.component_type_id
                                 WHERE e.kind = 'CAPACITY_TEST' ORDER BY asked.n
                                """)
                        .param(evidenceIds.toArray(UUID[]::new))
                        .query((r, n) ->
                                new Row(
                                        new CapacityTest(
                                                r.getObject(10, UUID.class),
                                                r.getObject(1, UUID.class),
                                                r.getTimestamp(2).toInstant(),
                                                Basis.valueOf(r.getString(3)),
                                                null,
                                                null,
                                                null,
                                                r.getString(4) == null
                                                        ? null
                                                        : new ProtocolName(
                                                                r.getString(4), r.getString(5)),
                                                r.getBoolean(9),
                                                false,
                                                r.getBoolean(6),
                                                r.getBigDecimal(7)),
                                        json.readValue(
                                                r.getString(8),
                                                new TypeReference<List<EvidenceValue>>() {})))
                        .list();
        if (rows.size() < evidenceIds.size()) throw Refusal.notFound("This capacity test");
        Map<ProtocolName, Optional<Protocol>> protocols = new HashMap<>();
        return rows.stream()
                .map(row ->
                        complete(
                                row.test(),
                                row.values(),
                                row.test().protocol() == null
                                        ? null
                                        : protocols
                                                .computeIfAbsent(
                                                        row.test().protocol(), context::protocol)
                                                .orElse(null)))
                .toList();
    }

    private static CapacityTest complete(
            CapacityTest t, List<EvidenceValue> list, Protocol protocol) {
        Map<String, EvidenceValue> values =
                list.stream()
                        .collect(Collectors.toMap(EvidenceValue::property, Function.identity()));
        // Whoever wrote the test stands for its protocol, also when the owner calculates with it
        // later.
        boolean active =
                protocol != null
                        && (protocol.status() == Protocol.Status.ACTIVE || t.protocolActive());
        // A protocol of the demo never counts for something real.
        if (active && Boolean.TRUE.equals(protocol.body().demoOnly()))
            active = t.basis() == Basis.SIMULATED;
        EvidenceValue capacity = values.get("DISCHARGE_CAPACITY");
        BigDecimal cycles = value(values, "CYCLE_COUNT");
        return new CapacityTest(
                t.evidenceId(),
                t.partId(),
                t.observedAt(),
                t.basis(),
                capacity.value(),
                capacity.uncertainty(),
                cycles == null ? null : cycles.intValue(),
                t.protocol(),
                active,
                protocol == null
                        || protocol.covers(
                                value(values, "TEMPERATURE_START"),
                                value(values, "DISCHARGE_CURRENT"),
                                t.ratedCapacityAh()),
                t.calibrated(),
                t.ratedCapacityAh());
    }

    private static BigDecimal value(Map<String, EvidenceValue> values, String property) {
        EvidenceValue value = values.get(property);
        return value == null ? null : value.value();
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public List<UUID> with(ProtocolName protocol) {
        return jdbc.sql(
                        """
                        SELECT id FROM current_evidence WHERE organisation_id = app_organisation() AND kind = 'CAPACITY_TEST'
                           AND protocol_code = ? AND protocol_version = ? ORDER BY observed_at, id
                        """)
                .params(protocol.code(), protocol.version())
                .query(UUID.class)
                .list();
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public List<UUID> ofModel(UUID partTypeId) {
        return jdbc.sql(
                        """
                        SELECT e.id FROM current_evidence e JOIN component_instance p ON p.id = e.component_instance_id
                         WHERE p.component_type_id = ? AND e.kind = 'CAPACITY_TEST' AND p.id IN (SELECT my_testable_parts()) ORDER BY e.observed_at, e.id
                        """)
                .param(partTypeId)
                .query(UUID.class)
                .list();
    }
}
