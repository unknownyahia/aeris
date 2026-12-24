package aeris.decisions.internal;

import aeris.assessment.api.Health;
import aeris.assessment.api.Standing;
import aeris.assessment.api.Standings;
import aeris.decisions.api.Colleague;
import aeris.decisions.api.Route;
import aeris.decisions.api.WorkKind;
import aeris.decisions.domain.Needs.Battery;
import aeris.decisions.domain.Needs.Decided;
import aeris.decisions.domain.Needs.Need;
import aeris.identity.api.PersonShort;
import aeris.identity.api.Role;
import aeris.shared.Days;
import aeris.shared.UuidV7;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** To-dos in the database, and what is needed to know which ones there should be. */
@Repository
public class WorkStore {
    /** The kinds that follow from the state of a battery. The database itself writes down disputed numbers. */
    private static final String[] LOOKED_AT =
            List.of(
                            WorkKind.DECISION_NEEDED,
                            WorkKind.TAKE_OUT,
                            WorkKind.TEST_DUE,
                            WorkKind.OUTCOME_MISSING,
                            WorkKind.FILE_BLOCKED)
                    .stream()
                    .map(Enum::name)
                    .toArray(String[]::new);

    private final JdbcClient jdbc;
    private final Standings standings;

    WorkStore(JdbcClient jdbc, Standings standings) {
        this.jdbc = jdbc;
        this.standings = standings;
    }

    public List<UUID> organisations() {
        return jdbc.sql("SELECT * FROM active_organisations()").query(UUID.class).list();
    }

    /** Of two servers that begin at the same moment, one goes on. */
    public boolean first(UUID organisation) {
        return jdbc.sql("SELECT pg_try_advisory_xact_lock(hashtextextended('work ' || ?, 0))")
                .param(organisation.toString())
                .query(Boolean.class)
                .single();
    }

    /** Every battery that can need somebody: the own ones, and what this organisation decided about or has to do. */
    public List<UUID> all() {
        return jdbc.sql(
                        """
                        SELECT p.id FROM my_parts_in_short() p WHERE p.owner_organisation_id = app_organisation() AND p.category = 'BATTERY'
                        UNION SELECT d.component_instance_id FROM decision d WHERE d.organisation_id = app_organisation() AND NOT EXISTS (SELECT 1 FROM decision_outcome o WHERE o.decision_id = d.id)
                        UNION SELECT w.component_instance_id FROM work_item w WHERE w.status = 'OPEN' AND w.component_instance_id IS NOT NULL
                        """)
                .query(UUID.class)
                .list();
    }

    public List<Battery> batteries(Collection<UUID> parts) {
        Map<UUID, Standing> found = standings.of(parts);
        return jdbc.sql(
                        """
                        SELECT x.id, c.component_instance_id IS NOT NULL AND p.retired_at IS NULL AS mine, c.holder_organisation_id = app_organisation() AS here,
                               least((SELECT min(i.valid_from) FROM component_installation i WHERE i.component_instance_id = x.id),
                                     (SELECT min(e.observed_at) FROM current_evidence e WHERE e.component_instance_id = x.id AND e.kind = 'FLIGHT_SUMMARY'),
                                     (SELECT u.first_used_on::timestamptz FROM battery_unit u WHERE u.component_instance_id = x.id)) AS used_since,
                               (SELECT i.valid_from FROM component_installation i WHERE i.component_instance_id = x.id AND i.valid_to IS NULL) AS in_since,
                               d.id AS decision, d.route, d.decided_at, d.test, d.test IS NOT NULL AND EXISTS (SELECT 1 FROM current_evidence e WHERE e.id = d.test) AS test_counts,
                               EXISTS (SELECT 1 FROM decision_outcome o WHERE o.decision_id = d.id) AS has_outcome,
                               (SELECT f.id FROM current_evidence e JOIN evidence_file y ON y.evidence_id = e.id JOIN stored_file f ON f.id = y.file_id
                                 WHERE e.component_instance_id = x.id AND e.organisation_id = app_organisation() AND f.scan_status = 'BLOCKED' ORDER BY f.uploaded_at DESC LIMIT 1) AS blocked
                          FROM unnest(CAST(:parts AS uuid[])) AS x (id) JOIN component_instance p ON p.id = x.id JOIN component_type t ON t.id = p.component_type_id AND t.category = 'BATTERY'
                          LEFT JOIN custody_of_my_parts() c ON c.component_instance_id = x.id AND c.owner_organisation_id = app_organisation()
                          LEFT JOIN LATERAL (SELECT d.id, d.route, d.decided_at, (SELECT y.evidence_id FROM part_assessment_evidence y WHERE y.assessment_id = d.assessment_id LIMIT 1) AS test
                                               FROM decision d WHERE d.component_instance_id = x.id AND d.organisation_id = app_organisation()
                                                AND NOT EXISTS (SELECT 1 FROM decision n WHERE n.replaces_decision_id = d.id) ORDER BY d.decided_at DESC, d.id DESC LIMIT 1) d ON true
                        """)
                .param("parts", parts.toArray(UUID[]::new))
                .query((r, n) -> {
                    UUID part = r.getObject("id", UUID.class);
                    Standing standing = found.getOrDefault(part, Standing.UNTESTED);
                    Health health = standing.health();
                    Timestamp since = r.getTimestamp("used_since");
                    Timestamp in = r.getTimestamp("in_since");
                    UUID decision = r.getObject("decision", UUID.class);
                    return new Battery(
                            part,
                            r.getBoolean("mine"),
                            r.getBoolean("here"),
                            since != null,
                            since == null ? null : Days.of(since.toInstant()),
                            in == null ? null : in.toInstant(),
                            standing.testId(),
                            health == null ? null : health.assessedAt(),
                            health == null || health.word() == null
                                    ? null
                                    : health.word() == Health.Word.GOOD,
                            standing.nextTestDue(),
                            decision == null
                                    ? null
                                    : new Decided(
                                            decision,
                                            Route.valueOf(r.getString("route")),
                                            r.getTimestamp("decided_at").toInstant(),
                                            r.getObject("test", UUID.class),
                                            r.getBoolean("test_counts"),
                                            r.getBoolean("has_outcome")),
                            r.getObject("blocked", UUID.class));
                })
                .list();
    }

    public record Open(UUID id, UUID part, WorkKind kind, UUID about, LocalDate dueOn) {}

    public List<Open> open(Collection<UUID> parts) {
        return jdbc.sql(
                        "SELECT id, component_instance_id, kind, about, due_on FROM work_item WHERE status = 'OPEN' AND component_instance_id = ANY (?) AND kind = ANY (?)")
                .params(parts.toArray(UUID[]::new), LOOKED_AT)
                .query((r, n) ->
                        new Open(
                                r.getObject(1, UUID.class),
                                r.getObject(2, UUID.class),
                                WorkKind.valueOf(r.getString(3)),
                                r.getObject(4, UUID.class),
                                r.getObject(5, LocalDate.class)))
                .list();
    }

    /** Writes a to-do down, unless it is there already or a person has put it aside for the same reason. */
    public boolean add(UUID part, Need need) {
        return jdbc.sql(
                                """
                                INSERT INTO work_item (id, organisation_id, component_instance_id, kind, about, due_on)
                                SELECT :id, app_organisation(), :part, :kind, :about, :due
                                 WHERE NOT EXISTS (SELECT 1 FROM work_item w WHERE w.organisation_id = app_organisation() AND w.component_instance_id = :part AND w.kind = :kind
                                                      AND w.status = 'DISMISSED' AND w.about = :about)
                                ON CONFLICT DO NOTHING
                                """)
                        .param("id", UuidV7.generate())
                        .param("part", part)
                        .param("kind", need.kind().name())
                        .param("about", need.about())
                        .param("due", need.dueOn())
                        .update()
                == 1;
    }

    public void update(UUID item, Need need) {
        jdbc.sql("UPDATE work_item SET about = ?, due_on = ? WHERE id = ? AND status = 'OPEN'")
                .params(Arrays.asList(need.about(), need.dueOn(), item))
                .update();
    }

    /** The reason is gone. A background round has no person, then nobody's name stands there. */
    public void done(UUID item) {
        jdbc.sql(
                        "UPDATE work_item SET status = 'DONE', closed_at = clock_timestamp(), closed_by = app_person() WHERE id = ? AND status = 'OPEN'")
                .param(item)
                .update();
    }

    /** `aboutMe`: it is a slip with the own tests of whoever is asking. */
    public record Item(UUID id, WorkKind kind, UUID part, boolean open, boolean aboutMe) {}

    public Optional<Item> item(UUID id) {
        return jdbc.sql(
                        """
                        SELECT w.kind, w.component_instance_id, w.status = 'OPEN', coalesce(l.person_id = app_person(), false)
                          FROM work_item w LEFT JOIN lesson l ON l.id = w.lesson_id WHERE w.id = ?
                        """)
                .param(id)
                .query((r, n) ->
                        new Item(
                                id,
                                WorkKind.valueOf(r.getString(1)),
                                r.getObject(2, UUID.class),
                                r.getBoolean(3),
                                r.getBoolean(4)))
                .optional();
    }

    /** What waits for whoever is asking. A to-do that belongs to somebody else does not. */
    public int count(Set<WorkKind> kinds) {
        return jdbc.sql(
                        """
                        SELECT count(*) FROM work_item w LEFT JOIN lesson l ON l.id = w.lesson_id
                         WHERE w.status = 'OPEN' AND (w.kind = ANY (?) OR l.person_id = app_person()) AND (w.assigned_to IS NULL OR w.assigned_to = app_person())
                        """)
                .param(kinds.stream().map(Enum::name).toArray(String[]::new))
                .query(Integer.class)
                .single();
    }

    /** Whoever may solve it: the role allows it, and a limit to some fleets does not hide the battery. */
    public List<Colleague> colleagues(Item item) {
        return jdbc.sql(
                        """
                        SELECT p.id, p.display_name, m.role FROM membership m JOIN person p ON p.id = m.person_id
                         WHERE m.organisation_id = app_organisation() AND m.ended_at IS NULL AND p.status = 'ACTIVE'
                           AND (m.role = ANY (:roles) OR m.person_id = (SELECT l.person_id FROM work_item w JOIN lesson l ON l.id = w.lesson_id WHERE w.id = :item))
                           AND (NOT EXISTS (SELECT 1 FROM membership_fleet f WHERE f.membership_id = m.id)
                                OR NOT EXISTS (SELECT 1 FROM component_installation i JOIN drone d ON d.id = i.drone_id WHERE i.component_instance_id = :part AND i.valid_to IS NULL
                                                  AND NOT EXISTS (SELECT 1 FROM membership_fleet f WHERE f.membership_id = m.id AND f.fleet_id = d.fleet_id)))
                         ORDER BY lower(p.display_name), p.id
                        """)
                .param("roles", solvers(item.kind()))
                .param("item", item.id())
                .param("part", item.part())
                .query((r, n) ->
                        new Colleague(
                                new PersonShort(r.getObject(1, UUID.class), r.getString(2)),
                                Role.valueOf(r.getString(3))))
                .list();
    }

    private static String[] solvers(WorkKind kind) {
        return Arrays.stream(Role.values())
                .filter(role -> role.permissions().contains(kind.solves()))
                .map(Enum::name)
                .toArray(String[]::new);
    }

    /** A to-do of somebody who has left, or who may not solve it any more, waits for everybody again. */
    public void release() {
        for (WorkKind kind : WorkKind.values())
            jdbc.sql(
                            """
                            UPDATE work_item w SET assigned_to = NULL WHERE w.status = 'OPEN' AND w.kind = ? AND w.assigned_to IS NOT NULL
                               AND NOT EXISTS (SELECT 1 FROM membership m WHERE m.organisation_id = app_organisation() AND m.person_id = w.assigned_to AND m.ended_at IS NULL AND m.role = ANY (?))
                               AND NOT EXISTS (SELECT 1 FROM lesson l WHERE l.id = w.lesson_id AND l.person_id = w.assigned_to)
                            """)
                    .params(kind.name(), solvers(kind))
                    .update();
    }

    public void assign(UUID item, UUID person) {
        jdbc.sql("UPDATE work_item SET assigned_to = ? WHERE id = ? AND status = 'OPEN'")
                .params(Arrays.asList(person, item))
                .update();
    }

    public boolean putAside(UUID item, String reason) {
        return jdbc.sql(
                                "UPDATE work_item SET status = 'DISMISSED', closed_at = clock_timestamp(), closed_by = app_person(), closed_note = ? WHERE id = ? AND status = 'OPEN'")
                        .params(reason, item)
                        .update()
                == 1;
    }
}
