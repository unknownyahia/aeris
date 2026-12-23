package aeris.decisions.internal;

import aeris.assessment.api.Finding;
import aeris.assessment.api.Health;
import aeris.assessment.api.Standings;
import aeris.decisions.api.Decision;
import aeris.decisions.api.Opinion;
import aeris.decisions.api.OtherRoute;
import aeris.decisions.api.Outcome;
import aeris.decisions.api.Outcome.Money;
import aeris.decisions.api.Route;
import aeris.identity.api.OrganisationShort;
import aeris.identity.api.PersonShort;
import aeris.parts.api.PartShort;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/** Decisions in the database. Nothing here is ever changed or deleted. */
@Repository
public class DecisionStore {
    /** What was known on the day of a decision. It stays, whatever happens to the battery later. */
    public record Known(PartShort part, Health health, List<Finding> findings) {}

    /** The part before a decision, and whether this organisation may decide about it. */
    public record Part(PartShort named, boolean ours, boolean retired) {}

    private final JdbcClient jdbc;
    private final ObjectMapper json;
    private final Standings standings;

    DecisionStore(JdbcClient jdbc, ObjectMapper json, Standings standings) {
        this.jdbc = jdbc;
        this.json = json;
        this.standings = standings;
    }

    /** Decisions about one part are written one after the other. */
    public Optional<Part> lock(UUID part) {
        jdbc.sql("SELECT pg_advisory_xact_lock(hashtextextended('decide ' || ?, 0))")
                .param(part.toString())
                .query((r, n) -> true)
                .single();
        return jdbc.sql(
                        """
                        SELECT p.public_code, p.serial_number, t.name, t.category,
                               EXISTS (SELECT 1 FROM part_custody c WHERE c.component_instance_id = p.id AND c.valid_to IS NULL AND c.owner_organisation_id = app_organisation()), p.retired_at IS NOT NULL
                          FROM component_instance p JOIN component_type t ON t.id = p.component_type_id
                         WHERE p.id = ? AND is_my_part(p.id)
                        """)
                .param(part)
                .query((r, n) ->
                        new Part(
                                new PartShort(
                                        part,
                                        r.getString(1),
                                        r.getString(2),
                                        r.getString(3),
                                        r.getString(4)),
                                r.getBoolean(5),
                                r.getBoolean(6)))
                .optional();
    }

    public void insert(
            UUID id,
            UUID part,
            Route route,
            String reason,
            UUID assessment,
            UUID replaces,
            List<OtherRoute> others,
            Known known) {
        jdbc.sql(
                        """
                        INSERT INTO decision (id, component_instance_id, route, reason, assessment_id, organisation_id, decided_by, replaces_decision_id)
                        VALUES (?, ?, ?, ?, ?, app_organisation(), app_person(), ?)
                        """)
                .params(Arrays.asList(id, part, route.name(), reason, assessment, replaces))
                .update();
        jdbc.sql(
                        "INSERT INTO decision_basis (id, component_instance_id, others, known) VALUES (?, ?, ?::jsonb, ?::jsonb)")
                .params(id, part, json.writeValueAsString(others), json.writeValueAsString(known))
                .update();
    }

    public void insert(UUID id, UUID decision, Outcome.How how, String note, Money saved) {
        jdbc.sql(
                        """
                        INSERT INTO decision_outcome (id, decision_id, outcome, note, money_saved, currency, recorded_by)
                        VALUES (?, ?, ?, nullif(btrim(?), ''), ?, ?, app_person())
                        """)
                .params(
                        Arrays.asList(
                                id,
                                decision,
                                how.name(),
                                note,
                                saved == null ? null : saved.amount(),
                                saved == null ? null : saved.currency()))
                .update();
    }

    public void insert(UUID id, Decision about, String opinion, Route route) {
        jdbc.sql(
                        """
                        INSERT INTO decision_opinion (id, decision_id, component_instance_id, route, opinion, organisation_id, written_by)
                        VALUES (?, ?, ?, ?, ?, app_organisation(), app_person())
                        """)
                .params(
                        Arrays.asList(
                                id,
                                about.id(),
                                about.part().id(),
                                route == null ? null : route.name(),
                                opinion))
                .update();
    }

    private static final String CURRENT =
            "NOT EXISTS (SELECT 1 FROM decision n WHERE n.replaces_decision_id = d.id)";

    /** The own decision that counts today. */
    public Optional<UUID> current(UUID part) {
        return Optional.ofNullable(current(List.of(part)).get(part));
    }

    /** The same for many parts, by part. */
    public Map<UUID, UUID> current(Collection<UUID> parts) {
        Map<UUID, UUID> found = new HashMap<>();
        jdbc.sql(
                        "SELECT DISTINCT ON (d.component_instance_id) d.component_instance_id, d.id FROM decision d WHERE d.component_instance_id = ANY (?) AND d.organisation_id = app_organisation() AND "
                                + CURRENT
                                + " ORDER BY d.component_instance_id, d.decided_at DESC, d.id DESC")
                .param(parts.toArray(UUID[]::new))
                .query(r -> {
                    found.put(r.getObject(1, UUID.class), r.getObject(2, UUID.class));
                });
        return found;
    }

    private static final String DECISION =
            """
            SELECT d.id, d.route, d.reason, d.suggested_route, d.assessment_id, d.decided_at, d.replaces_decision_id,
                   (SELECT n.id FROM decision n WHERE n.replaces_decision_id = d.id) AS replaced_by, d.organisation_id, organisation_name(d.organisation_id) AS organisation,
                   w.id AS person_id, w.display_name AS person, p.id AS part_id, p.public_code, p.serial_number, t.name AS type_name, t.category, b.others::text, b.known::text,
                   (SELECT jsonb_agg(jsonb_build_object('id', o.id, 'outcome', o.outcome, 'note', o.note, 'recordedAt', o.recorded_at, 'person', jsonb_build_object('id', q.id, 'name', q.display_name),
                                     'moneySaved', CASE WHEN o.money_saved IS NOT NULL THEN jsonb_build_object('amount', trim_scale(o.money_saved), 'currency', o.currency) END) ORDER BY o.recorded_at, o.id)
                      FROM decision_outcome o JOIN person q ON q.id = o.recorded_by WHERE o.decision_id = d.id)::text AS outcomes,
                   (SELECT jsonb_agg(jsonb_build_object('id', o.id, 'opinion', o.opinion, 'route', o.route, 'writtenAt', o.written_at, 'person', jsonb_build_object('id', q.id, 'name', q.display_name))
                                     ORDER BY o.written_at, o.id)
                      FROM decision_opinion o JOIN person q ON q.id = o.written_by WHERE o.decision_id = d.id)::text AS opinions
              FROM decision d JOIN component_instance p ON p.id = d.component_instance_id JOIN component_type t ON t.id = p.component_type_id
              LEFT JOIN decision_basis b ON b.id = d.id LEFT JOIN person w ON w.id = d.decided_by AND d.organisation_id = app_organisation()
            """;

    public Map<UUID, Decision> with(Collection<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        Map<UUID, Decision> found = new LinkedHashMap<>();
        for (Decision d :
                complete(
                        jdbc.sql(DECISION + " WHERE d.id = ANY (?)")
                                .param(ids.toArray(UUID[]::new))
                                .query(this::decision)
                                .list())) found.put(d.id(), d);
        return found;
    }

    public List<Decision> about(UUID part) {
        return complete(
                jdbc.sql(
                                DECISION
                                        + " WHERE d.component_instance_id = ? ORDER BY d.decided_at DESC, d.id DESC LIMIT 200")
                        .param(part)
                        .query(this::decision)
                        .list());
    }

    /** The own decisions that nobody has replaced, the newest first. */
    public List<Decision> all(Integer year, Route route, Instant before, UUID beforeId, int limit) {
        return complete(
                jdbc.sql(
                                DECISION
                                        + " WHERE d.organisation_id = app_organisation() AND "
                                        + CURRENT
                                        + """
                                         AND (CAST(:year AS integer) IS NULL OR extract(year FROM d.decided_at AT TIME ZONE 'Asia/Qatar') = :year)
                                         AND (CAST(:route AS text) IS NULL OR d.route = :route)
                                         AND (CAST(:before AS timestamptz) IS NULL OR (d.decided_at, d.id) < (:before, CAST(:id AS uuid)))
                                         ORDER BY d.decided_at DESC, d.id DESC LIMIT :limit
                                        """)
                        .param("year", year)
                        .param("route", route == null ? null : route.name())
                        .param("before", before == null ? null : Timestamp.from(before))
                        .param("id", beforeId)
                        .param("limit", limit)
                        .query(this::decision)
                        .list());
    }

    /** The same model, and at most five points more or less. Only decisions that somebody has looked back at. */
    public List<Decision> alike(UUID part, BigDecimal percent) {
        return complete(
                jdbc.sql(
                                DECISION
                                        + """
                                         JOIN part_assessment a ON a.id = d.assessment_id
                                         WHERE d.organisation_id = app_organisation() AND d.component_instance_id <> :part
                                           AND p.component_type_id = (SELECT component_type_id FROM component_instance WHERE id = :part)
                                           AND abs(a.capacity_retention * 100 - :percent) <= 5 AND EXISTS (SELECT 1 FROM decision_outcome o WHERE o.decision_id = d.id)
                                         ORDER BY d.decided_at DESC, d.id DESC LIMIT 20
                                        """)
                        .param("part", part)
                        .param("percent", percent)
                        .query(this::decision)
                        .list());
    }

    private Decision decision(ResultSet r, int n) throws SQLException {
        String known = r.getString("known");
        String others = r.getString("others");
        UUID person = r.getObject("person_id", UUID.class);
        Known then = known == null ? null : json.readValue(known, Known.class);
        return new Decision(
                r.getObject("id", UUID.class),
                then != null
                        ? then.part()
                        : new PartShort(
                                r.getObject("part_id", UUID.class),
                                r.getString("public_code"),
                                r.getString("serial_number"),
                                r.getString("type_name"),
                                r.getString("category")),
                Route.valueOf(r.getString("route")),
                r.getString("reason"),
                r.getString("suggested_route") == null
                        ? null
                        : Route.valueOf(r.getString("suggested_route")),
                r.getObject("assessment_id", UUID.class),
                then == null ? null : then.health(),
                then == null ? List.of() : then.findings(),
                others == null
                        ? null
                        : json.readValue(others, new TypeReference<List<OtherRoute>>() {}),
                new OrganisationShort(
                        r.getObject("organisation_id", UUID.class), r.getString("organisation")),
                person == null ? null : new PersonShort(person, r.getString("person")),
                r.getTimestamp("decided_at").toInstant(),
                r.getObject("replaces_decision_id", UUID.class),
                r.getObject("replaced_by", UUID.class),
                list(r.getString("outcomes"), new TypeReference<List<Outcome>>() {}),
                list(r.getString("opinions"), new TypeReference<List<Opinion>>() {}));
    }

    private <T> List<T> list(String text, TypeReference<List<T>> type) {
        return text == null ? List.of() : json.readValue(text, type);
    }

    /** Decisions of before did not keep their result. It stands next to its test, and never changes either. */
    private List<Decision> complete(List<Decision> decisions) {
        List<UUID> missing =
                decisions.stream()
                        .filter(d -> d.health() == null)
                        .map(Decision::assessmentId)
                        .filter(Objects::nonNull)
                        .toList();
        if (missing.isEmpty()) return decisions;
        Map<UUID, Health> results = standings.results(missing);
        List<Decision> complete = new ArrayList<>();
        for (Decision d : decisions)
            complete.add(
                    d.health() != null || d.assessmentId() == null
                            ? d
                            : new Decision(
                                    d.id(),
                                    d.part(),
                                    d.route(),
                                    d.reason(),
                                    d.suggestedRoute(),
                                    d.assessmentId(),
                                    results.get(d.assessmentId()),
                                    d.findings(),
                                    d.others(),
                                    d.organisation(),
                                    d.person(),
                                    d.decidedAt(),
                                    d.replaces(),
                                    d.replacedBy(),
                                    d.outcomes(),
                                    d.opinions()));
        return complete;
    }
}
