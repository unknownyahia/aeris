package aeris.views.application;

import aeris.assessment.api.Health;
import aeris.assessment.api.Standing;
import aeris.assessment.api.Standings;
import aeris.decisions.api.WorkKind;
import aeris.identity.api.Access;
import aeris.identity.api.OrganisationShort;
import aeris.identity.api.Permission;
import aeris.parts.api.Labels;
import aeris.parts.api.PartShort;
import aeris.shared.Page;
import aeris.shared.Refusal;
import aeris.views.application.PartViews.Counts;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Drones with everything that is in them. Their parts have a health, and a drone itself has none. Reads only. */
@Service
public class DroneViews {
    public record Named(UUID id, String name) {}

    public record Model(UUID id, String name, String maker) {}

    /** A place in the drone. Without a part it is empty. */
    public record Slot(
            String code,
            String name,
            String category,
            boolean required,
            PartShort part,
            Instant since,
            Health health) {}

    public record Drone(
            UUID id,
            String code,
            String serialNumber,
            Model model,
            Named fleet,
            boolean inUse,
            int version,
            List<Slot> slots,
            OrganisationShort owner,
            Instant createdAt,
            int openWork,
            LocalDate nextTestDue) {}

    public record BatteryIn(UUID partId, String code, Health health) {}

    public record NextWork(UUID id, WorkKind kind, UUID partId) {}

    public record LastChange(Instant at, String text) {}

    /** One line of the fleet. */
    public record Summary(
            UUID id,
            String code,
            String model,
            Named fleet,
            boolean inUse,
            int slotsFilled,
            int slotsTotal,
            int partsAssessed,
            BatteryIn battery,
            int moreBatteries,
            int openWork,
            NextWork nextWork,
            LastChange lastChange) {}

    /** `withWork` says how many of all of them have something to do, and not only of this page. */
    public record Summaries(List<Summary> items, String next, Counts counts, int withWork) {}

    /** What somebody wants to see. The words are also the filter in the address of the page. */
    public enum Wanted {
        GOOD,
        WORN,
        WEAK,
        NOT_ENOUGH_DATA;

        boolean is(Health.Word word) {
            return this == NOT_ENOUGH_DATA
                    ? word == null
                    : word != null && name().equals(word.name());
        }
    }

    private final JdbcClient jdbc;
    private final Access access;
    private final Standings standings;
    private final Labels labels;

    DroneViews(JdbcClient jdbc, Access access, Standings standings, Labels labels) {
        this.jdbc = jdbc;
        this.access = access;
        this.standings = standings;
        this.labels = labels;
    }

    /** What is needed to count, to sort and to choose. */
    private record Line(UUID id, String code, List<UUID> batteries) {}

    /** What needs a look first: a weak battery, then one without a result, then a worn one. */
    private static final List<Health.Word> URGENT =
            Arrays.asList(Health.Word.WEAK, null, Health.Word.WORN, Health.Word.GOOD);

    /**
     * The fleet, by code. As with the parts: the first question asks little about all drones, for the counts, and the
     * others ask a lot about one page. `search` finds a drone also by the label or the number of a battery in it, because
     * that is what a person at the drone can scan, and by a code that it had before, because that may still stand on it.
     */
    @Transactional(readOnly = true)
    public Summaries list(
            UUID fleet,
            String search,
            Wanted wanted,
            boolean onlyWithWork,
            int limit,
            String cursor) {
        access.require(Permission.READ);
        List<String> after = Page.after(cursor, 2);
        List<Line> all = lines(fleet, search == null || search.isBlank() ? null : search);
        Map<UUID, Health.Word> words =
                standings.words(
                        all.stream()
                                .flatMap(line -> line.batteries().stream())
                                .distinct()
                                .toList());
        Map<UUID, Integer> worst = new HashMap<>();
        for (Line line : all)
            for (UUID battery : line.batteries())
                worst.merge(line.id(), URGENT.indexOf(words.get(battery)), Math::min);
        Function<Line, Health.Word> health =
                line -> worst.containsKey(line.id()) ? URGENT.get(worst.get(line.id())) : null;
        int[] by = new int[4];
        for (Line line : all) {
            Health.Word word = health.apply(line);
            by[word == null ? 3 : word.ordinal()]++;
        }
        Map<UUID, Open> work = open();
        List<Line> page =
                all.stream()
                        .filter(l -> wanted == null || wanted.is(health.apply(l)))
                        .filter(l -> !onlyWithWork || work.containsKey(l.id()))
                        .filter(l -> after == null || compare(l, after.get(0), after.get(1)) > 0)
                        .limit(limit + 1L)
                        .toList();
        Page<Summary> lines =
                Page.of(
                        summaries(page, work),
                        limit,
                        s -> List.of(s.code().toLowerCase(Locale.ROOT), s.id()));
        return new Summaries(
                lines.items(),
                lines.next(),
                new Counts(all.size(), by[0], by[1], by[2], by[3]),
                (int) all.stream().filter(line -> work.containsKey(line.id())).count());
    }

    /** One row for each battery in a drone, and one for a drone without any. What is out of use comes only with a search. */
    private List<Line> lines(UUID fleet, String search) {
        Map<UUID, Line> all = new LinkedHashMap<>();
        Set<UUID> found = new HashSet<>();
        jdbc.sql(
                        """
                        SELECT d.id, d.public_code, p.id, CAST(:words AS text) IS NULL OR p.id = :labelled
                               OR plain_number(:words) <> '' AND (strpos(plain_number(d.public_code), plain_number(:words)) > 0 OR strpos(plain_number(d.serial_number), plain_number(:words)) > 0
                                  OR strpos(plain_number(p.public_code), plain_number(:words)) > 0 OR strpos(plain_number(p.serial_number), plain_number(:words)) > 0
                                  OR d.id IN (SELECT x.drone_id FROM drone_change x WHERE x.kind IN ('CODE', 'NUMBER') AND strpos(plain_number(x.before), plain_number(:words)) > 0))
                          FROM drone d LEFT JOIN component_installation i ON i.drone_id = d.id AND i.valid_to IS NULL
                               AND EXISTS (SELECT 1 FROM product_slot_definition s WHERE s.product_model_id = d.product_model_id AND s.slot_code = i.slot_code AND s.expected_category = 'BATTERY')
                          LEFT JOIN component_instance p ON p.id = i.component_instance_id
                         WHERE d.id IN (SELECT my_drones()) AND (CAST(:fleet AS uuid) IS NULL OR d.fleet_id = :fleet) AND (CAST(:words AS text) IS NOT NULL OR d.status <> 'RETIRED')
                         ORDER BY lower(d.public_code) COLLATE "C", d.id, length(i.slot_code), i.slot_code LIMIT 20000
                        """)
                .param("fleet", fleet)
                .param("words", search)
                .param("labelled", search == null ? null : labels.find(search).orElse(null))
                .query(r -> {
                    UUID id = r.getObject(1, UUID.class);
                    if (!all.containsKey(id))
                        all.put(id, new Line(id, r.getString(2), new ArrayList<>()));
                    UUID battery = r.getObject(3, UUID.class);
                    if (battery != null) all.get(id).batteries().add(battery);
                    if (r.getBoolean(4)) found.add(id);
                });
        return all.values().stream().filter(line -> found.contains(line.id())).toList();
    }

    /** What is open about one drone, or about something in it: how much, and what comes first. */
    private record Open(int count, NextWork next) {}

    /** All drones with an open to-do. The most urgent one comes first, in the order of the kinds, as on the page "Work queue". */
    private Map<UUID, Open> open() {
        Map<UUID, Open> open = new HashMap<>();
        jdbc.sql(
                        """
                        SELECT coalesce(w.drone_id, i.drone_id), w.id, w.kind, w.component_instance_id
                          FROM work_item w LEFT JOIN component_installation i ON i.component_instance_id = w.component_instance_id AND i.valid_to IS NULL
                         WHERE w.status = 'OPEN' AND coalesce(w.drone_id, i.drone_id) IS NOT NULL ORDER BY array_position(:kinds, w.kind::text), w.due_on NULLS FIRST, w.id
                        """)
                .param(
                        "kinds",
                        Arrays.stream(WorkKind.values()).map(Enum::name).toArray(String[]::new))
                .query(r -> {
                    NextWork work =
                            new NextWork(
                                    r.getObject(2, UUID.class),
                                    WorkKind.valueOf(r.getString(3)),
                                    r.getObject(4, UUID.class));
                    open.merge(
                            r.getObject(1, UUID.class),
                            new Open(1, work),
                            (all, more) -> new Open(all.count() + 1, all.next()));
                });
        return open;
    }

    private static int compare(Line line, String code, String id) {
        int byCode = line.code().toLowerCase(Locale.ROOT).compareTo(code);
        return byCode != 0 ? byCode : line.id().toString().compareTo(id);
    }

    /** The battery that a line shows, when there are several. */
    private static UUID first(List<UUID> batteries, Map<UUID, Standing> found) {
        Function<UUID, Health> health = b -> found.getOrDefault(b, Standing.UNTESTED).health();
        return batteries.stream()
                .min(
                        Comparator.<UUID>comparingInt(b -> URGENT.indexOf(wordOf(health.apply(b))))
                                .thenComparing(b -> {
                                    Health h = health.apply(b);
                                    return h == null || h.retentionPercent() == null
                                            ? BigDecimal.ZERO
                                            : h.retentionPercent();
                                }))
                .orElse(null);
    }

    private static Health.Word wordOf(Health health) {
        return health == null ? null : health.word();
    }

    /** Three questions, whether the page has one line or two hundred. */
    private List<Summary> summaries(List<Line> page, Map<UUID, Open> work) {
        UUID[] drones = page.stream().map(Line::id).toArray(UUID[]::new);
        Map<UUID, List<UUID>> inside = new HashMap<>();
        jdbc.sql(
                        "SELECT drone_id, component_instance_id FROM component_installation WHERE drone_id = ANY (?) AND valid_to IS NULL")
                .param(drones)
                .query(r -> {
                    inside.computeIfAbsent(r.getObject(1, UUID.class), id -> new ArrayList<>())
                            .add(r.getObject(2, UUID.class));
                });
        Map<UUID, Standing> found =
                standings.of(inside.values().stream().flatMap(List::stream).toList());
        Map<UUID, UUID> shown = new HashMap<>();
        Map<UUID, Integer> more = new HashMap<>();
        for (Line line : page) {
            shown.put(line.id(), first(line.batteries(), found));
            more.put(line.id(), Math.max(0, line.batteries().size() - 1));
        }
        Map<UUID, String> codes = new HashMap<>();
        jdbc.sql("SELECT id, public_code FROM component_instance WHERE id = ANY (?)")
                .param(shown.values().stream().filter(Objects::nonNull).toArray(UUID[]::new))
                .query(r -> {
                    codes.put(r.getObject(1, UUID.class), r.getString(2));
                });
        Map<UUID, Summary> lines = new HashMap<>();
        jdbc.sql(
                        """
                        SELECT d.id, d.public_code, m.name, f.id, f.name, d.status <> 'RETIRED', (SELECT count(*) FROM product_slot_definition s WHERE s.product_model_id = d.product_model_id),
                               CASE WHEN x.changed_at > e.effective_at THEN x.kind ELSE e.event_type END, greatest(e.effective_at, x.changed_at), s.display_name, s.expected_category
                          FROM drone d JOIN product_model m ON m.id = d.product_model_id LEFT JOIN fleet f ON f.id = d.fleet_id
                          LEFT JOIN LATERAL (SELECT l.* FROM lifecycle_event l WHERE l.drone_id = d.id ORDER BY l.lifecycle_version DESC LIMIT 1) e ON true
                          LEFT JOIN LATERAL (SELECT c.kind, c.changed_at FROM drone_change c WHERE c.drone_id = d.id ORDER BY c.changed_at DESC LIMIT 1) x ON true
                          LEFT JOIN component_installation c ON c.drone_id = d.id AND CASE WHEN e.event_type = 'COMPONENT_REMOVED' THEN c.removed_lifecycle_version ELSE c.installed_lifecycle_version END = e.lifecycle_version
                          LEFT JOIN product_slot_definition s ON s.product_model_id = d.product_model_id AND s.slot_code = c.slot_code
                         WHERE d.id = ANY (?)
                        """)
                .param(drones)
                .query(r -> {
                    UUID id = r.getObject(1, UUID.class);
                    List<UUID> parts = inside.getOrDefault(id, List.of());
                    UUID battery = shown.get(id);
                    Open open = work.getOrDefault(id, new Open(0, null));
                    lines.put(
                            id,
                            new Summary(
                                    id,
                                    r.getString(2),
                                    r.getString(3),
                                    r.getObject(4) == null
                                            ? null
                                            : new Named(r.getObject(4, UUID.class), r.getString(5)),
                                    r.getBoolean(6),
                                    parts.size(),
                                    r.getInt(7),
                                    (int)
                                            parts.stream()
                                                    .map(found::get)
                                                    .filter(s ->
                                                            s != null
                                                                    && s.health() != null
                                                                    && s.health().retentionPercent()
                                                                            != null)
                                                    .count(),
                                    battery == null
                                            ? null
                                            : new BatteryIn(
                                                    battery,
                                                    codes.get(battery),
                                                    found.getOrDefault(battery, Standing.UNTESTED)
                                                            .health()),
                                    more.get(id),
                                    open.count(),
                                    open.next(),
                                    r.getString(8) == null
                                            ? null
                                            : new LastChange(
                                                    r.getTimestamp(9).toInstant(),
                                                    inShort(
                                                            r.getString(8),
                                                            "BATTERY".equals(r.getString(11))
                                                                    ? "Battery"
                                                                    : r.getString(10)))));
                });
        return page.stream().map(l -> lines.get(l.id())).toList();
    }

    private static String inShort(String event, String place) {
        return switch (event) {
            case "DRONE_REGISTERED" -> "Registered";
            case "COMPONENT_INSTALLED" -> place + " put in";
            case "COMPONENT_REPLACED" -> place + " swapped";
            case "COMPONENT_REMOVED" -> place + " taken out";
            case "CODE" -> "New code";
            case "NUMBER" -> "Number put right";
            case "FLEET" -> "Another fleet";
            case "OUT_OF_USE" -> "Out of use";
            case "BACK_IN_USE" -> "In use again";
            default -> "Maintenance";
        };
    }

    @Transactional(readOnly = true)
    public Drone drone(UUID id) {
        access.require(Permission.READ);
        List<Slot> slots = slots(id);
        List<UUID> parts =
                slots.stream().map(Slot::part).filter(Objects::nonNull).map(PartShort::id).toList();
        Map<UUID, Standing> found = standings.of(parts);
        List<Slot> withHealth =
                slots.stream()
                        .map(s ->
                                s.part() == null
                                        ? s
                                        : new Slot(
                                                s.code(),
                                                s.name(),
                                                s.category(),
                                                s.required(),
                                                s.part(),
                                                s.since(),
                                                found.getOrDefault(s.part().id(), Standing.UNTESTED)
                                                        .health()))
                        .toList();
        LocalDate next =
                found.values().stream()
                        .map(Standing::nextTestDue)
                        .filter(Objects::nonNull)
                        .min(LocalDate::compareTo)
                        .orElse(null);
        return jdbc.sql(
                        """
                        SELECT d.public_code, d.serial_number, m.id, m.name, f.id, f.name, d.status <> 'RETIRED', d.lifecycle_version,
                               c.owner_organisation_id, organisation_name(c.owner_organisation_id), d.created_at,
                               (SELECT count(*) FROM work_item w WHERE w.status = 'OPEN' AND (w.drone_id = d.id OR w.component_instance_id = ANY (:parts))), m.maker
                          FROM drone d JOIN product_model m ON m.id = d.product_model_id LEFT JOIN fleet f ON f.id = d.fleet_id
                          JOIN drone_custody c ON c.drone_id = d.id AND c.valid_to IS NULL
                         WHERE d.id = :id AND is_my_drone(d.id)
                        """)
                .param("id", id)
                .param("parts", parts.toArray(UUID[]::new))
                .query((r, n) ->
                        new Drone(
                                id,
                                r.getString(1),
                                r.getString(2),
                                new Model(
                                        r.getObject(3, UUID.class),
                                        r.getString(4),
                                        r.getString(13)),
                                r.getObject(5) == null
                                        ? null
                                        : new Named(r.getObject(5, UUID.class), r.getString(6)),
                                r.getBoolean(7),
                                r.getInt(8),
                                withHealth,
                                new OrganisationShort(r.getObject(9, UUID.class), r.getString(10)),
                                r.getTimestamp(11).toInstant(),
                                r.getInt(12),
                                next))
                .optional()
                .orElseThrow(() -> Refusal.notFound("This drone"));
    }

    private List<Slot> slots(UUID drone) {
        return jdbc.sql(
                        """
                        SELECT s.slot_code, s.display_name, s.expected_category, s.mandatory, i.valid_from, p.id, p.public_code, p.serial_number, t.name, t.category
                          FROM drone d JOIN product_slot_definition s ON s.product_model_id = d.product_model_id
                          LEFT JOIN component_installation i ON i.drone_id = d.id AND i.slot_code = s.slot_code AND i.valid_to IS NULL
                          LEFT JOIN component_instance p ON p.id = i.component_instance_id LEFT JOIN component_type t ON t.id = p.component_type_id
                         WHERE d.id = ? ORDER BY s.expected_category <> 'BATTERY', s.expected_category, s.position, length(s.slot_code), s.slot_code
                        """)
                .param(drone)
                .query((r, n) ->
                        new Slot(
                                r.getString(1),
                                r.getString(2),
                                r.getString(3),
                                r.getBoolean(4),
                                r.getObject(6) == null
                                        ? null
                                        : new PartShort(
                                                r.getObject(6, UUID.class),
                                                r.getString(7),
                                                r.getString(8),
                                                r.getString(9),
                                                r.getString(10)),
                                r.getTimestamp(5) == null ? null : r.getTimestamp(5).toInstant(),
                                null))
                .list();
    }
}
