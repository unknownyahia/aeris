package aeris.evidence.application;

import aeris.evidence.api.ProtocolName;
import aeris.evidence.api.ProtocolSwitchedOn;
import aeris.evidence.domain.Source;
import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.shared.Days;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.UuidV7;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/** Test devices and other sources of values, and the written methods for tests. */
@Service
public class SourceService {
    public record SourceView(
            UUID id,
            Source.Kind kind,
            String name,
            String maker,
            String model,
            String serialNumber,
            String calibrationReference,
            LocalDate calibratedUntil,
            boolean active,
            boolean sendsItself) {}

    public record NewSource(
            Source.Kind kind,
            String name,
            String maker,
            String model,
            String serialNumber,
            String calibrationReference,
            LocalDate calibratedUntil) {}

    public record ProtocolView(
            String code,
            String version,
            String title,
            String status,
            Map<String, Object> body,
            String reviewedBy,
            LocalDate reviewedOn) {}

    private static final String SOURCE =
            "SELECT id, kind, name, maker, model, serial_number, calibration_reference, calibrated_until, active, client_id IS NOT NULL FROM evidence_source WHERE organisation_id = app_organisation()";
    private static final String PROTOCOL =
            """
            SELECT p.code, p.version, p.title, CASE WHEN p.status = 'DRAFT' AND a.reviewed_on IS NOT NULL THEN 'ACTIVE' ELSE p.status END, p.body::text,
                   coalesce(a.reviewed_by, p.reviewed_by), coalesce(a.reviewed_on, p.reviewed_on)
              FROM test_protocol p LEFT JOIN protocol_activation a
                   ON a.protocol_code = p.code AND a.protocol_version = p.version AND a.organisation_id = app_organisation()
            """;
    private final JdbcClient jdbc;
    private final Access access;
    private final Once once;
    private final ApplicationEventPublisher events;
    private final ObjectMapper json;

    SourceService(
            JdbcClient jdbc,
            Access access,
            Once once,
            ApplicationEventPublisher events,
            ObjectMapper json) {
        this.jdbc = jdbc;
        this.access = access;
        this.once = once;
        this.events = events;
        this.json = json;
    }

    private static SourceView readSource(java.sql.ResultSet row, int n)
            throws java.sql.SQLException {
        return new SourceView(
                row.getObject(1, UUID.class),
                Source.Kind.valueOf(row.getString(2)),
                row.getString(3),
                row.getString(4),
                row.getString(5),
                row.getString(6),
                row.getString(7),
                row.getObject(8, LocalDate.class),
                row.getBoolean(9),
                row.getBoolean(10));
    }

    @Transactional(readOnly = true)
    public List<SourceView> sources() {
        access.require(Permission.READ);
        return jdbc.sql(SOURCE + " ORDER BY active DESC, lower(name), id LIMIT 500")
                .query(SourceService::readSource)
                .list();
    }

    private SourceView source(UUID id) {
        return jdbc.sql(SOURCE + " AND id = ?")
                .param(id)
                .query(SourceService::readSource)
                .optional()
                .orElseThrow(() -> Refusal.notFound("This test device"));
    }

    @Transactional
    public SourceView add(String key, NewSource input) {
        access.require(Permission.SETUP);
        // The simulator makes its own source. Nobody else may speak in its name.
        if (input.kind() == Source.Kind.SIMULATOR)
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST, "kind", "Only the simulator itself is a simulator.");
        return once.answer(
                "add source",
                key,
                input,
                SourceView.class,
                () -> {
                    UUID id = UuidV7.generate();
                    jdbc.sql(
                                    """
                                    INSERT INTO evidence_source (id, organisation_id, kind, name, maker, model, serial_number, calibration_reference, calibrated_until)
                                    VALUES (?, ?, ?, btrim(?), nullif(btrim(?), ''), nullif(btrim(?), ''), nullif(btrim(?), ''), nullif(btrim(?), ''), ?)
                                    """)
                            .params(
                                    Arrays.asList(
                                            id,
                                            access.organisation(),
                                            input.kind().name(),
                                            input.name(),
                                            input.maker(),
                                            input.model(),
                                            input.serialNumber(),
                                            input.calibrationReference(),
                                            input.calibratedUntil()))
                            .update();
                    return source(id);
                });
    }

    /** What is empty stays as it is. */
    @Transactional
    public SourceView change(
            UUID id, String calibrationReference, LocalDate calibratedUntil, Boolean active) {
        access.require(Permission.SETUP);
        source(id);
        jdbc.sql(
                        """
                        UPDATE evidence_source SET calibration_reference = coalesce(nullif(btrim(?), ''), calibration_reference),
                               calibrated_until = coalesce(?::date, calibrated_until), active = coalesce(?::boolean, active) WHERE id = ?
                        """)
                .params(Arrays.asList(calibrationReference, calibratedUntil, active, id))
                .update();
        return source(id);
    }

    private ProtocolView readProtocol(java.sql.ResultSet row, int n) throws java.sql.SQLException {
        return new ProtocolView(
                row.getString(1),
                row.getString(2),
                row.getString(3),
                row.getString(4),
                json.readValue(row.getString(5), new TypeReference<Map<String, Object>>() {}),
                row.getString(6),
                row.getObject(7, LocalDate.class));
    }

    @Transactional(readOnly = true)
    public List<ProtocolView> protocols() {
        access.require(Permission.READ);
        return jdbc.sql(
                        PROTOCOL
                                + " ORDER BY p.code, string_to_array(p.version, '.')::int[] DESC LIMIT 200")
                .query(this::readProtocol)
                .list();
    }

    private ProtocolView protocol(ProtocolName name) {
        return jdbc.sql(PROTOCOL + " WHERE p.code = ? AND p.version = ?")
                .params(name.code(), name.version())
                .query(this::readProtocol)
                .optional()
                .orElseThrow(() -> Refusal.notFound("This protocol"));
    }

    /** From now on results with this protocol count here. The name of the expert stays with it for ever. */
    @Transactional
    public ProtocolView activate(ProtocolName name, String reviewedBy, LocalDate reviewedOn) {
        access.require(Permission.SETUP);
        ProtocolView before = protocol(name);
        if (before.status().equals("ACTIVE")) return before;
        if (before.status().equals("RETIRED"))
            throw Refusal.of(
                    ErrorCode.PROTOCOL_REQUIRED,
                    "This protocol is no longer used. Choose a newer version.");
        if (reviewedOn.isAfter(Days.of(Instant.now())))
            throw Refusal.of(
                    ErrorCode.FUTURE_OBSERVATION, "reviewedOn", "This day lies in the future.");
        jdbc.sql(
                        """
                        INSERT INTO protocol_activation (organisation_id, protocol_code, protocol_version, reviewed_by, reviewed_on, activated_by)
                        VALUES (?, ?, ?, btrim(?), ?, ?) ON CONFLICT DO NOTHING
                        """)
                .params(
                        access.organisation(),
                        name.code(),
                        name.version(),
                        reviewedBy,
                        reviewedOn,
                        access.person())
                .update();
        events.publishEvent(new ProtocolSwitchedOn(name));
        return protocol(name);
    }
}
