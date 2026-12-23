package aeris.views.application;

import aeris.assessment.api.Finding;
import aeris.assessment.api.Health;
import aeris.assessment.api.Standing;
import aeris.assessment.api.Standings;
import aeris.decisions.api.Decision;
import aeris.decisions.api.Decisions;
import aeris.identity.api.Access;
import aeris.identity.api.OrganisationShort;
import aeris.identity.api.Permission;
import aeris.parts.api.BatteryUnit;
import aeris.parts.api.BatteryUnit.EuStatus;
import aeris.parts.api.ElectronicsChange;
import aeris.parts.api.Identifier;
import aeris.parts.api.Label;
import aeris.parts.api.Labels;
import aeris.parts.api.PartNumbers;
import aeris.parts.api.PartTypeShort;
import aeris.shared.Page;
import aeris.shared.Refusal;
import aeris.shared.SearchWords;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeSet;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** One part, and the list of parts, with everything that several modules know about them. Reads only. */
@Service
public class PartViews {
    public enum State {
        INSTALLED,
        IN_STOCK,
        WITH_OTHER_ORGANISATION,
        RETIRED
    }

    public record InDrone(UUID id, String code, String slot) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Where(
            State state,
            InDrone drone,
            OrganisationShort holder,
            @JsonInclude(JsonInclude.Include.ALWAYS) Instant since) {}

    public record Summary(
            UUID id,
            String code,
            String serialNumber,
            String typeName,
            String category,
            Where where,
            Health health,
            Instant lastTestAt,
            LocalDate nextTestDue,
            int openWork) {}

    /** How many there are by health, whatever the page shows. */
    public record Counts(int all, int good, int worn, int weak, int none) {}

    public record Summaries(List<Summary> items, String next, Counts counts) {}

    public record DroneShort(UUID id, String code) {}

    public record Stay(
            State state, DroneShort drone, OrganisationShort holder, Instant from, Instant until) {}

    /** All flights with this battery that AERIS knows. `simulated` when at least one of them never happened. */
    public record Flights(int count, BigDecimal minutes, Instant last, boolean simulated) {}

    public record Part(
            UUID id,
            String code,
            PartTypeShort type,
            List<Identifier> identifiers,
            String noNumberReason,
            List<Label> labels,
            Where where,
            List<Stay> stays,
            OrganisationShort owner,
            OrganisationShort holder,
            @JsonInclude(JsonInclude.Include.NON_NULL) BatteryUnit battery,
            List<ElectronicsChange> electronicsChanges,
            Flights flights,
            Health health,
            List<Finding> findings,
            LocalDate nextTestDue,
            Decision latestDecision,
            int version,
            Instant createdAt,
            Instant retiredAt) {}

    /** A guest sees the part, but not the drone of somebody else. Then `d` is empty. */
    private static final String STATE =
            """
            CASE WHEN p.status = 'RETIRED' THEN 'RETIRED' WHEN d.id IS NOT NULL THEN 'INSTALLED' WHEN c.holder_organisation_id = app_organisation() THEN 'IN_STOCK'
                 ELSE 'WITH_OTHER_ORGANISATION' END AS state
            """;

    private static final String PLACE =
            """
              FROM component_instance p JOIN component_type t ON t.id = p.component_type_id
              LEFT JOIN component_installation i ON i.component_instance_id = p.id AND i.valid_to IS NULL LEFT JOIN drone d ON d.id = i.drone_id
            """;

    /** Every part this organisation may see today, and where it is. */
    private static final String SEEN =
            PLACE + " JOIN custody_of_my_parts() c ON c.component_instance_id = p.id WHERE true";

    /** Everything that is needed to show a part. */
    private static final String LINE =
            """
            SELECT p.id, p.public_code, p.serial_number, p.no_number_reason, p.status, p.created_at, p.retired_at, p.version, t.id AS type_id, t.type_code, t.name AS type_name,
                   t.category, t.manufacturer, i.drone_id, d.public_code AS drone_code, i.slot_code, i.valid_from AS installed_at,
                   c.owner_organisation_id AS owner_id, organisation_name(c.owner_organisation_id) AS owner_name,
                   c.holder_organisation_id AS holder_id, organisation_name(c.holder_organisation_id) AS holder_name, c.valid_from AS held_since,
                   (SELECT max(x.valid_to) FROM component_installation x WHERE x.component_instance_id = p.id) AS removed_at,
            """
                    + STATE;

    /** One battery costs nothing more when there are thousands. A part that we may not see has no custody here. */
    private static final String ONE =
            LINE + PLACE + " JOIN LATERAL custody_of_part(p.id) c ON true WHERE p.id = ?";

    private final JdbcClient jdbc;
    private final Access access;
    private final Standings standings;
    private final PartNumbers numbers;
    private final Decisions decisions;
    private final Labels labels;

    PartViews(
            JdbcClient jdbc,
            Access access,
            Standings standings,
            PartNumbers numbers,
            Decisions decisions,
            Labels labels) {
        this.jdbc = jdbc;
        this.access = access;
        this.standings = standings;
        this.numbers = numbers;
        this.decisions = decisions;
        this.labels = labels;
    }

    private record Row(
            UUID id,
            String code,
            String serialNumber,
            String noNumberReason,
            PartTypeShort type,
            Where where,
            OrganisationShort owner,
            OrganisationShort holder,
            int version,
            Instant createdAt,
            Instant retiredAt) {}

    private Row row(ResultSet r, int n) throws SQLException {
        OrganisationShort owner = organisation(r, "owner");
        OrganisationShort holder = organisation(r, "holder");
        return new Row(
                r.getObject("id", UUID.class),
                r.getString("public_code"),
                r.getString("serial_number"),
                r.getString("no_number_reason"),
                new PartTypeShort(
                        r.getObject("type_id", UUID.class),
                        r.getString("type_code"),
                        r.getString("type_name"),
                        r.getString("category"),
                        r.getString("manufacturer")),
                where(r, holder),
                owner,
                holder,
                r.getInt("version"),
                r.getTimestamp("created_at").toInstant(),
                instant(r, "retired_at"));
    }

    private Where where(ResultSet r, OrganisationShort holder) throws SQLException {
        State state = State.valueOf(r.getString("state"));
        Instant since = later(instant(r, "held_since"), instant(r, "removed_at"));
        return switch (state) {
            case RETIRED -> new Where(state, null, null, instant(r, "retired_at"));
            case INSTALLED ->
                    new Where(
                            state,
                            new InDrone(
                                    r.getObject("drone_id", UUID.class),
                                    r.getString("drone_code"),
                                    r.getString("slot_code")),
                            null,
                            instant(r, "installed_at"));
            case IN_STOCK -> new Where(state, null, null, since);
            case WITH_OTHER_ORGANISATION -> new Where(state, null, holder, since);
        };
    }

    private static OrganisationShort organisation(ResultSet r, String which) throws SQLException {
        return new OrganisationShort(
                r.getObject(which + "_id", UUID.class), r.getString(which + "_name"));
    }

    private static Instant instant(ResultSet r, String column) throws SQLException {
        Timestamp at = r.getTimestamp(column);
        return at == null ? null : at.toInstant();
    }

    private static Instant later(Instant a, Instant b) {
        return a == null || (b != null && b.isAfter(a)) ? b : a;
    }

    @Transactional(readOnly = true)
    public Summaries list(String category, State where, String search, int limit, String cursor) {
        access.require(Permission.READ);
        List<String> after = Page.after(cursor, 2);
        // The counts need every part, and the page needs everything about some of them. So the
        // first
        // question asks little about many, and the second one a lot about few.
        // A scanner types the whole address of a label into the field, and that finds its part too.
        String words = SearchWords.of(search);
        List<Place> all =
                jdbc
                        .sql(
                                """
                                SELECT p.id, p.public_code,
                                       CASE WHEN p.retired THEN 'RETIRED' WHEN p.drone_id IS NOT NULL THEN 'INSTALLED' WHEN p.holder_organisation_id = app_organisation() THEN 'IN_STOCK'
                                            ELSE 'WITH_OTHER_ORGANISATION' END
                                  FROM my_parts_in_short() p
                                 WHERE (CAST(:category AS text) IS NULL OR p.category = :category)
                                   AND (CAST(:words AS text) IS NULL OR p.id = :labelled OR plain_number(:words) <> ''
                                        AND (strpos(plain_number(p.public_code), plain_number(:words)) > 0
                                             OR EXISTS (SELECT 1 FROM part_identifier n WHERE n.component_instance_id = p.id AND n.status <> 'WRONG' AND strpos(plain_number(n.value), plain_number(:words)) > 0)))
                                 ORDER BY lower(p.public_code) COLLATE "C", p.id LIMIT 5000
                                """)
                        .param("category", category)
                        .param("words", words)
                        .param("labelled", words == null ? null : labels.find(words).orElse(null))
                        .query((r, n) ->
                                new Place(
                                        r.getObject(1, UUID.class),
                                        r.getString(2),
                                        State.valueOf(r.getString(3))))
                        .list()
                        .stream()
                        .filter(p -> shows(p.state(), where, words != null))
                        .toList();
        List<UUID> page =
                all.stream()
                        .filter(p -> after == null || compare(p, after.get(0), after.get(1)) > 0)
                        .limit(limit + 1L)
                        .map(Place::id)
                        .toList();
        Map<UUID, Summary> lines = summaries(page);
        Page<Summary> summaries =
                Page.of(
                        page.stream().map(lines::get).toList(),
                        limit,
                        s -> List.of(s.code().toLowerCase(Locale.ROOT), s.id()));
        return new Summaries(summaries.items(), summaries.next(), counts(all));
    }

    /** What is needed to count and to sort. */
    private record Place(UUID id, String code, State state) {}

    /** Retired parts appear only when somebody asks for them, by state or by their number. */
    private static boolean shows(State state, State wanted, boolean search) {
        return wanted == null ? search || state != State.RETIRED : state == wanted;
    }

    private static int compare(Place place, String code, String id) {
        int byCode = place.code().toLowerCase(Locale.ROOT).compareTo(code);
        return byCode != 0 ? byCode : place.id().toString().compareTo(id);
    }

    private Counts counts(List<Place> all) {
        Map<UUID, Health.Word> words = standings.words(all.stream().map(Place::id).toList());
        int[] by = new int[4];
        for (Place place : all) {
            Health.Word word = words.get(place.id());
            by[word == null ? 3 : word.ordinal()]++;
        }
        return new Counts(all.size(), by[0], by[1], by[2], by[3]);
    }

    private static Summary summary(Row row, Standing standing, int openWork) {
        return new Summary(
                row.id(),
                row.code(),
                row.serialNumber(),
                row.type().name(),
                row.type().category(),
                row.where(),
                standing.health(),
                standing.lastTestAt(),
                standing.nextTestDue(),
                openWork);
    }

    /** The lines of some parts, for a page that shows them next to something else. */
    @Transactional(readOnly = true)
    public Map<UUID, Summary> summaries(List<UUID> parts) {
        access.require(Permission.READ);
        Map<UUID, Standing> found = standings.of(parts);
        Map<UUID, Integer> work = openWork(parts);
        Map<UUID, Summary> lines = new java.util.HashMap<>();
        for (Row row :
                jdbc.sql(LINE + SEEN + " AND p.id = ANY (?)")
                        .param(parts.toArray(UUID[]::new))
                        .query(this::row)
                        .list())
            lines.put(
                    row.id(),
                    summary(
                            row,
                            found.getOrDefault(row.id(), Standing.UNTESTED),
                            work.getOrDefault(row.id(), 0)));
        return lines;
    }

    private Map<UUID, Integer> openWork(List<UUID> parts) {
        Map<UUID, Integer> open = new java.util.HashMap<>();
        if (!parts.isEmpty())
            jdbc.sql(
                            "SELECT component_instance_id, count(*) FROM work_item WHERE status = 'OPEN' AND component_instance_id = ANY (?) GROUP BY 1")
                    .param(parts.toArray(UUID[]::new))
                    .query(r -> {
                        open.put(r.getObject(1, UUID.class), r.getInt(2));
                    });
        return open;
    }

    @Transactional(readOnly = true)
    public Part part(UUID id) {
        access.require(Permission.READ);
        Row row =
                jdbc.sql(ONE)
                        .param(id)
                        .query(this::row)
                        .optional()
                        .orElseThrow(() -> Refusal.notFound("This part"));
        Standing standing = standings.of(id);
        return new Part(
                row.id(),
                row.code(),
                row.type(),
                numbers.of(id),
                row.noNumberReason(),
                labels.of(id),
                row.where(),
                stays(row),
                row.owner(),
                row.holder(),
                battery(id),
                numbers.electronics(id),
                flights(id),
                standing.health(),
                standings.findings(id, standing.health()),
                standing.nextTestDue(),
                decisions.latest(id).orElse(null),
                row.version(),
                row.createdAt(),
                row.retiredAt());
    }

    private BatteryUnit battery(UUID part) {
        return jdbc.sql(
                        "SELECT to_char(manufactured_month, 'YYYY-MM'), manufactured_place, batch_code, first_used_on, eu_status FROM battery_unit WHERE component_instance_id = ?")
                .param(part)
                .query((r, n) ->
                        new BatteryUnit(
                                r.getString(1),
                                r.getString(2),
                                r.getString(3),
                                r.getObject(4, LocalDate.class),
                                EuStatus.valueOf(r.getString(5))))
                .optional()
                .orElse(null);
    }

    private Flights flights(UUID part) {
        Flights all =
                jdbc.sql(
                                """
                                SELECT count(*), trim_scale(round(sum(v.value), 1)), max(e.observed_at), coalesce(bool_or(e.basis = 'SIMULATED'), false)
                                  FROM current_evidence e LEFT JOIN evidence_value v ON v.evidence_id = e.id AND v.property_code = 'FLIGHT_TIME'
                                 WHERE e.component_instance_id = ? AND e.kind = 'FLIGHT_SUMMARY'
                                """)
                        .param(part)
                        .query((r, n) ->
                                new Flights(
                                        r.getInt(1),
                                        r.getBigDecimal(2),
                                        r.getTimestamp(3) == null
                                                ? null
                                                : r.getTimestamp(3).toInstant(),
                                        r.getBoolean(4)))
                        .single();
        return all.count() == 0 ? null : all;
    }

    private record Flight(DroneShort drone, Instant from, Instant until) {}

    private record Held(OrganisationShort by, Instant from, Instant until) {}

    /** Where the part has been, the newest first. The drone of somebody else has no name here. */
    private List<Stay> stays(Row row) {
        List<Flight> flights =
                jdbc.sql(
                                """
                                SELECT d.id, d.public_code, i.valid_from, i.valid_to FROM installations_of_part(?) i LEFT JOIN drone d ON d.id = i.drone_id ORDER BY i.valid_from
                                """)
                        .param(row.id())
                        .query((r, n) ->
                                new Flight(
                                        r.getObject(1) == null
                                                ? null
                                                : new DroneShort(
                                                        r.getObject(1, UUID.class), r.getString(2)),
                                        r.getTimestamp(3).toInstant(),
                                        instant(r, "valid_to")))
                        .list();
        List<Held> holders =
                jdbc.sql(
                                """
                                SELECT holder_organisation_id, organisation_name(holder_organisation_id), valid_from, valid_to FROM past_of_part(?) ORDER BY valid_from
                                """)
                        .param(row.id())
                        .query((r, n) ->
                                new Held(
                                        new OrganisationShort(
                                                r.getObject(1, UUID.class), r.getString(2)),
                                        r.getTimestamp(3).toInstant(),
                                        instant(r, "valid_to")))
                        .list();
        TreeSet<Instant> changes = new TreeSet<>();
        for (Flight f : flights) {
            changes.add(f.from());
            if (f.until() != null) changes.add(f.until());
        }
        for (Held h : holders) {
            changes.add(h.from());
            if (h.until() != null) changes.add(h.until());
        }
        if (row.retiredAt() != null) changes.add(row.retiredAt());
        List<Stay> stays = new ArrayList<>();
        for (Instant from : changes) {
            if (row.retiredAt() != null && !from.isBefore(row.retiredAt())) break;
            Instant until = changes.higher(from);
            Stay now = stay(flights, holders, from, until);
            if (now == null) continue;
            Stay last = stays.isEmpty() ? null : stays.getLast();
            boolean same =
                    last != null
                            && last.state() == now.state()
                            && java.util.Objects.equals(last.drone(), now.drone())
                            && java.util.Objects.equals(last.holder(), now.holder())
                            && from.equals(last.until());
            if (same)
                stays.set(
                        stays.size() - 1,
                        new Stay(last.state(), last.drone(), last.holder(), last.from(), until));
            else stays.add(now);
        }
        return stays.reversed().stream().limit(20).toList();
    }

    private Stay stay(List<Flight> flights, List<Held> holders, Instant from, Instant until) {
        for (Flight f : flights)
            if (!f.from().isAfter(from) && (f.until() == null || f.until().isAfter(from)))
                return new Stay(State.INSTALLED, f.drone(), null, from, until);
        for (Held h : holders)
            if (!h.from().isAfter(from) && (h.until() == null || h.until().isAfter(from)))
                return h.by().id().equals(access.organisation())
                        ? new Stay(State.IN_STOCK, null, null, from, until)
                        : new Stay(State.WITH_OTHER_ORGANISATION, null, h.by(), from, until);
        return null;
    }
}
