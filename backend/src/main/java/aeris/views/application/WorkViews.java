package aeris.views.application;

import aeris.assessment.api.Health;
import aeris.assessment.api.Standings;
import aeris.decisions.api.Decision;
import aeris.decisions.api.Decisions;
import aeris.decisions.api.Route;
import aeris.decisions.api.WorkDesk;
import aeris.decisions.api.WorkKind;
import aeris.identity.api.Access;
import aeris.identity.api.Permission;
import aeris.identity.api.PersonShort;
import aeris.parts.api.Identifier;
import aeris.parts.api.NumberStatus;
import aeris.parts.api.PartNumbers;
import aeris.parts.api.PartShort;
import aeris.shared.Days;
import aeris.shared.Page;
import aeris.shared.Refusal;
import aeris.views.application.PartViews.Summary;
import aeris.views.application.PartViews.Where;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What needs a person, the most urgent first, and what comes next. Reads only. */
@Service
public class WorkViews {
    public enum Status {
        OPEN,
        DONE,
        DISMISSED
    }

    public record DecisionShort(UUID id, Route route, Instant decidedAt) {}

    /** `again`: somebody had changed something because of it, and it came back. */
    public record LessonShort(UUID id, String slip, String device, String person, boolean again) {}

    /** Who gave the to-do to the person that has it now. Nobody, when AERIS did it. */
    public record Given(PersonShort by, Instant at) {}

    public record Item(
            UUID id,
            WorkKind kind,
            PartShort part,
            Where where,
            Health health,
            String number,
            PartShort otherPart,
            DecisionShort decision,
            LessonShort lesson,
            LocalDate dueOn,
            PersonShort assignedTo,
            Given given,
            boolean mine,
            Status status,
            String dismissReason,
            Instant createdAt) {}

    public record Later(LocalDate on, WorkKind kind, PartShort part) {}

    public record Week(int tests, int swaps, int decisions) {}

    public record Queue(List<Item> items, String next, List<Later> later, Week thisWeek) {}

    /** More than anybody can read. The hourly round never writes so many for a fleet that is looked after. */
    private static final int MOST = 5_000;

    private static final int SOON = 10;
    private static final int OUTCOME_DAYS = 90;

    private final JdbcClient jdbc;
    private final Access access;
    private final Standings standings;
    private final Decisions decisions;
    private final WorkDesk desk;
    private final PartViews parts;
    private final PartNumbers numbers;
    private final Clock clock;

    WorkViews(
            JdbcClient jdbc,
            Access access,
            Standings standings,
            Decisions decisions,
            WorkDesk desk,
            PartViews parts,
            PartNumbers numbers,
            Clock clock) {
        this.jdbc = jdbc;
        this.access = access;
        this.standings = standings;
        this.decisions = decisions;
        this.desk = desk;
        this.parts = parts;
        this.numbers = numbers;
        this.clock = clock;
    }

    /** What is needed to sort, and what a line needs besides its battery. */
    private record Row(
            UUID id,
            WorkKind kind,
            UUID part,
            UUID about,
            LocalDate dueOn,
            PersonShort assignedTo,
            Given given,
            boolean mine,
            boolean flies,
            Status status,
            String dismissReason,
            Instant createdAt,
            LessonShort lesson) {}

    private static final String ROWS =
            """
            SELECT w.id, w.kind, w.component_instance_id, w.about, w.due_on, w.assigned_to, w.status, w.closed_note, w.created_at,
                   CASE WHEN w.assigned_to IS NOT NULL THEN (SELECT a.display_name FROM person a WHERE a.id = w.assigned_to) END AS display_name,
                   g.changed_at AS given_at, g.changed_by AS given_by, CASE WHEN g.changed_by IS NOT NULL THEN (SELECT a.display_name FROM person a WHERE a.id = g.changed_by) END AS giver,
                   EXISTS (SELECT 1 FROM component_installation i WHERE i.component_instance_id = w.component_instance_id AND i.valid_to IS NULL) AS flies,
                   (w.kind = ANY (:mine) OR l.person_id = app_person()) AND (w.assigned_to IS NULL OR w.assigned_to = app_person()) AS mine,
                   l.id AS lesson, l.slip, l.earlier_lesson_id IS NOT NULL AS again,
                   CASE WHEN l.source_id IS NOT NULL THEN (SELECT s.name FROM evidence_source s WHERE s.id = l.source_id) END AS device,
                   CASE WHEN l.person_id IS NOT NULL THEN (SELECT p.display_name FROM person p WHERE p.id = l.person_id) END AS person
              FROM work_item w LEFT JOIN lesson l ON l.id = w.lesson_id
              LEFT JOIN LATERAL (SELECT c.changed_at, c.changed_by FROM setting_change c WHERE c.about_id = w.id ORDER BY c.changed_at DESC LIMIT 1) g ON w.assigned_to IS NOT NULL
             WHERE (l.id IS NULL OR :corrects OR l.person_id = app_person()) AND w.kind = ANY (:known)
            """;

    /** After going back, a newer AERIS may have left kinds behind that this one has never heard of. */
    private static final String[] KNOWN =
            Arrays.stream(WorkKind.values()).map(Enum::name).toArray(String[]::new);

    private Row row(ResultSet r, int n) throws SQLException {
        UUID lesson = r.getObject("lesson", UUID.class);
        UUID assigned = r.getObject("assigned_to", UUID.class);
        UUID giver = r.getObject("given_by", UUID.class);
        Timestamp given = r.getTimestamp("given_at");
        return new Row(
                r.getObject("id", UUID.class),
                WorkKind.valueOf(r.getString("kind")),
                r.getObject("component_instance_id", UUID.class),
                r.getObject("about", UUID.class),
                r.getObject("due_on", LocalDate.class),
                assigned == null ? null : new PersonShort(assigned, r.getString("display_name")),
                given == null
                        ? null
                        : new Given(
                                giver == null ? null : new PersonShort(giver, r.getString("giver")),
                                given.toInstant()),
                r.getBoolean("mine"),
                r.getBoolean("flies"),
                Status.valueOf(r.getString("status")),
                "DISMISSED".equals(r.getString("status")) ? r.getString("closed_note") : null,
                r.getTimestamp("created_at").toInstant(),
                lesson == null
                        ? null
                        : new LessonShort(
                                lesson,
                                r.getString("slip"),
                                r.getString("device"),
                                r.getString("person"),
                                r.getBoolean("again")));
    }

    private JdbcClient.StatementSpec ask(String condition) {
        return jdbc.sql(ROWS + condition)
                .param("mine", desk.mine().stream().map(Enum::name).toArray(String[]::new))
                .param("corrects", access.has(Permission.EVIDENCE_CORRECT))
                .param("known", KNOWN);
    }

    @Transactional(readOnly = true)
    public Queue queue(Status status, WorkKind kind, int limit, String cursor) {
        access.require(Permission.READ);
        List<Row> rows =
                new ArrayList<>(
                        ask(" AND w.status = :status AND (CAST(:kind AS text) IS NULL OR w.kind = :kind) ORDER BY w.closed_at DESC NULLS LAST, w.id LIMIT "
                                        + MOST)
                                .param("status", status.name())
                                .param("kind", kind == null ? null : kind.name())
                                .query(this::row)
                                .list());
        if (status == Status.OPEN) mostUrgentFirst(rows);
        List<String> after = Page.after(cursor, 2);
        int from = after == null ? 0 : placeAfter(rows, after);
        List<Row> page = rows.subList(from, Math.min(rows.size(), from + limit));
        int until = from + page.size();
        String next =
                until == rows.size() ? null : Page.cursor(List.of(until, page.getLast().id()));
        return new Queue(items(page), next, later(), thisWeek());
    }

    /** After the to-do where the last page ended. When that one is gone, where it was. */
    private static int placeAfter(List<Row> rows, List<String> after) {
        for (int i = 0; i < rows.size(); i++)
            if (rows.get(i).id().toString().equals(after.get(1))) return i + 1;
        return Math.clamp(Integer.parseInt(after.get(0)), 0, rows.size());
    }

    /** A weak battery that still flies, then other decisions, then the order of the kinds. What others solve comes last. */
    private void mostUrgentFirst(List<Row> rows) {
        List<UUID> undecided =
                rows.stream()
                        .filter(r -> r.kind() == WorkKind.DECISION_NEEDED)
                        .map(Row::part)
                        .toList();
        Map<UUID, BigDecimal> left = standings.percent(undecided);
        rows.sort(
                Comparator.comparing((Row r) -> !r.mine())
                        .thenComparing(Row::kind)
                        .thenComparing(r -> !r.flies())
                        .thenComparing(r -> left.getOrDefault(r.part(), BigDecimal.valueOf(1000)))
                        .thenComparing(Row::dueOn, Comparator.nullsFirst(Comparator.naturalOrder()))
                        .thenComparing(Row::createdAt)
                        .thenComparing(Row::id));
    }

    private List<Item> items(List<Row> rows) {
        Set<UUID> batteries = new HashSet<>();
        Map<UUID, Identifier> twice = new HashMap<>();
        List<UUID> decided = new ArrayList<>();
        for (Row r : rows) {
            if (r.part() != null) batteries.add(r.part());
            if (r.kind() == WorkKind.IDENTITY_DISPUTED)
                numbers.of(r.part()).stream()
                        .filter(n ->
                                n.status() == NumberStatus.DISPUTED
                                        || (n.alsoOn() != null && !n.alsoOn().isEmpty()))
                        .findFirst()
                        .ifPresent(n -> twice.put(r.part(), n));
            if (aboutDecision(r)) decided.add(r.about());
        }
        twice.values()
                .forEach(n -> {
                    if (n.alsoOn() != null) n.alsoOn().forEach(o -> batteries.add(o.id()));
                });
        Map<UUID, Summary> lines = parts.summaries(List.copyOf(batteries));
        Map<UUID, Decision> about = new HashMap<>(decisions.with(decided));
        List<Row> undecided =
                rows.stream().filter(r -> r.kind() == WorkKind.DECISION_NEEDED).toList();
        Map<UUID, Decision> latest = decisions.latest(undecided.stream().map(Row::part).toList());
        for (Row r : undecided)
            if (latest.containsKey(r.part())) about.put(r.id(), latest.get(r.part()));
        return rows.stream().map(r -> item(r, lines, about, twice)).toList();
    }

    private static boolean aboutDecision(Row r) {
        return r.kind() == WorkKind.OUTCOME_MISSING || r.kind() == WorkKind.TAKE_OUT;
    }

    private static Item item(
            Row r,
            Map<UUID, Summary> lines,
            Map<UUID, Decision> about,
            Map<UUID, Identifier> twice) {
        Summary line = r.part() == null ? null : lines.get(r.part());
        Decision decision = about.get(aboutDecision(r) ? r.about() : r.id());
        Identifier number = r.kind() == WorkKind.IDENTITY_DISPUTED ? twice.get(r.part()) : null;
        Summary other =
                number == null || number.alsoOn() == null || number.alsoOn().isEmpty()
                        ? null
                        : lines.get(number.alsoOn().getFirst().id());
        return new Item(
                r.id(),
                r.kind(),
                line != null ? shortOf(line) : decision == null ? null : decision.part(),
                line == null ? null : line.where(),
                line == null ? null : line.health(),
                number == null ? null : number.value(),
                other == null ? null : shortOf(other),
                decision == null
                        ? null
                        : new DecisionShort(decision.id(), decision.route(), decision.decidedAt()),
                r.lesson(),
                r.dueOn(),
                r.assignedTo(),
                r.given(),
                r.mine(),
                r.status(),
                r.dismissReason(),
                r.createdAt());
    }

    private static PartShort shortOf(Summary line) {
        return new PartShort(
                line.id(), line.code(), line.serialNumber(), line.typeName(), line.category());
    }

    @Transactional(readOnly = true)
    public Item item(UUID id) {
        access.require(Permission.READ);
        Row row =
                ask(" AND w.id = :id")
                        .param("id", id)
                        .query(this::row)
                        .optional()
                        .orElseThrow(() -> Refusal.notFound("This to-do"));
        return items(List.of(row)).getFirst();
    }

    private record Coming(LocalDate on, WorkKind kind, UUID part) {}

    /** The next tests of batteries that stay, and the next questions about decisions. */
    private List<Later> later() {
        LocalDate today = Days.of(clock.instant());
        List<UUID> staying =
                jdbc.sql(
                                """
                                SELECT p.id FROM my_parts_in_short() p
                                 WHERE p.category = 'BATTERY' AND NOT p.retired AND p.owner_organisation_id = app_organisation() AND p.holder_organisation_id = app_organisation()
                                   AND NOT EXISTS (SELECT 1 FROM decision d WHERE d.component_instance_id = p.id AND d.organisation_id = app_organisation() AND d.route IN ('REUSE', 'HARVEST', 'RECYCLE')
                                                      AND NOT EXISTS (SELECT 1 FROM decision n WHERE n.replaces_decision_id = d.id))
                                """)
                        .query(UUID.class)
                        .list();
        List<Coming> coming = new ArrayList<>();
        standings
                .due(staying)
                .forEach((part, due) -> {
                    if (due.isAfter(today)) coming.add(new Coming(due, WorkKind.TEST_DUE, part));
                });
        coming.addAll(
                jdbc.sql(
                                """
                                SELECT d.component_instance_id, d.decided_at FROM decision d WHERE d.organisation_id = app_organisation() AND d.route <> 'TEST_AGAIN' AND d.decided_at > ?
                                   AND NOT EXISTS (SELECT 1 FROM decision n WHERE n.replaces_decision_id = d.id) AND NOT EXISTS (SELECT 1 FROM decision_outcome o WHERE o.decision_id = d.id)
                                 ORDER BY d.decided_at LIMIT 10
                                """)
                        .param(Timestamp.from(clock.instant().minus(Duration.ofDays(OUTCOME_DAYS))))
                        .query((r, n) ->
                                new Coming(
                                        Days.of(r.getTimestamp(2).toInstant())
                                                .plusDays(OUTCOME_DAYS),
                                        WorkKind.OUTCOME_MISSING,
                                        r.getObject(1, UUID.class)))
                        .list());
        coming.sort(Comparator.comparing(Coming::on).thenComparing(Coming::part));
        List<Coming> next = coming.subList(0, Math.min(SOON, coming.size()));
        Map<UUID, Summary> lines = parts.summaries(ids(next));
        return next.stream()
                .map(c -> {
                    Summary line = lines.get(c.part());
                    return line == null ? null : new Later(c.on(), c.kind(), shortOf(line));
                })
                .filter(Objects::nonNull)
                .toList();
    }

    private static List<UUID> ids(Collection<Coming> coming) {
        return coming.stream().map(Coming::part).distinct().toList();
    }

    private Week thisWeek() {
        Timestamp since = Timestamp.from(clock.instant().minus(Duration.ofDays(7)));
        return jdbc.sql(
                        """
                        SELECT (SELECT count(*) FROM evidence e WHERE e.organisation_id = app_organisation() AND e.recorded_at > :since AND e.kind IN ('CAPACITY_TEST', 'RESISTANCE_TEST') AND e.corrects_evidence_id IS NULL),
                               (SELECT count(*) FROM replacement_event r JOIN lifecycle_event l ON l.id = r.lifecycle_event_id
                                 WHERE r.slot_code LIKE 'BATTERY%' AND l.recorded_at > :since AND l.drone_id IN (SELECT my_drones())),
                               (SELECT count(*) FROM decision d WHERE d.organisation_id = app_organisation() AND d.decided_at > :since)
                        """)
                .param("since", since)
                .query((r, n) -> new Week(r.getInt(1), r.getInt(2), r.getInt(3)))
                .single();
    }
}
