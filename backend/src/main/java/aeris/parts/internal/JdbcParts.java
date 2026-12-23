package aeris.parts.internal;

import aeris.parts.api.PartFacts;
import aeris.parts.api.Parts;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.NavigableMap;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
class JdbcParts implements Parts {
    private static final Pattern ID =
            Pattern.compile("(?i)[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}");
    private final JdbcClient jdbc;

    JdbcParts(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public UUID called(String name) {
        if (ID.matcher(name).matches()) return UUID.fromString(name);
        List<Called> found =
                called(List.of(name)).getOrDefault(name, List.of()).stream()
                        .filter(Called::mayTest)
                        .toList();
        if (found.isEmpty()) throw Refusal.notFound("A part with this code or number");
        if (found.size() > 1)
            throw Refusal.of(
                    ErrorCode.NUMBER_ALREADY_USED,
                    "partId",
                    "More than one part carries this number, so AERIS cannot know which one it was. Send its own code.");
        return found.getFirst().id();
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<String, List<Called>> called(Collection<String> names) {
        return named("plain_number", names);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<String, List<Called>> nearly(Collection<String> names) {
        return named("number_by_look", names);
    }

    /**
     * Every name with the parts that carry it, as their own code or as a number of the maker. A file can bring two thousand
     * names, and the database may then compare each of them with each part. So it only says what each one is called in plain
     * letters, and they find each other here.
     */
    private Map<String, List<Called>> named(String plainly, Collection<String> names) {
        Map<String, List<String>> asked = new HashMap<>();
        jdbc.sql("SELECT name, " + plainly + "(name) FROM unnest(CAST(? AS text[])) AS name")
                .param(names.toArray(String[]::new))
                .query(r -> {
                    if (!r.getString(2).isEmpty())
                        asked.computeIfAbsent(r.getString(2), plain -> new ArrayList<>())
                                .add(r.getString(1));
                });
        if (asked.isEmpty()) return Map.of();
        Map<UUID, Called> parts = new LinkedHashMap<>();
        Map<UUID, String> codes = new HashMap<>();
        jdbc.sql(
                        "SELECT p.id, p.public_code, p.id IN (SELECT my_testable_parts()), "
                                + plainly
                                + "(p.public_code) FROM my_parts_in_short() p WHERE NOT p.retired ORDER BY p.public_code, p.id")
                .query(r -> {
                    UUID id = r.getObject(1, UUID.class);
                    parts.put(id, new Called(id, r.getString(2), r.getBoolean(3)));
                    codes.put(id, r.getString(4));
                });
        Map<UUID, Set<String>> numbers = new HashMap<>();
        jdbc.sql(
                        "SELECT component_instance_id, "
                                + plainly
                                + "(value) FROM part_identifier WHERE status IN ('ACTIVE', 'DISPUTED')")
                .query(r -> {
                    numbers.computeIfAbsent(
                                    r.getObject(1, UUID.class), part -> new LinkedHashSet<>())
                            .add(r.getString(2));
                });
        Map<String, List<Called>> byCode = new HashMap<>();
        Map<String, List<Called>> byNumber = new HashMap<>();
        for (Called part : parts.values()) {
            for (String name : asked.getOrDefault(codes.get(part.id()), List.of()))
                byCode.computeIfAbsent(name, n -> new ArrayList<>()).add(part);
            for (String number : numbers.getOrDefault(part.id(), Set.of()))
                for (String name : asked.getOrDefault(number, List.of()))
                    byNumber.computeIfAbsent(name, n -> new ArrayList<>()).add(part);
        }
        // The own code was given so that nothing else has it. A number of a maker can be anything.
        byNumber.putAll(byCode);
        return byNumber;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public PartFacts get(UUID partId) {
        PartFacts part = get(List.of(partId)).get(partId);
        if (part == null) throw Refusal.notFound("This part");
        return part;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<UUID, PartFacts> get(Collection<UUID> partIds) {
        Map<UUID, PartFacts> found = new HashMap<>();
        jdbc.sql(
                        """
                        SELECT p.id, p.public_code, p.component_type_id, t.category, p.created_at, u.manufactured_month, trim_scale(m.rated_capacity_ah),
                               ARRAY(SELECT c.changed_at FROM electronics_change c WHERE c.component_instance_id = p.id ORDER BY c.changed_at, c.id),
                               ARRAY(SELECT c.cycles_before FROM electronics_change c WHERE c.component_instance_id = p.id ORDER BY c.changed_at, c.id)
                          FROM component_instance p JOIN component_type t ON t.id = p.component_type_id
                          LEFT JOIN battery_unit u ON u.component_instance_id = p.id
                          LEFT JOIN battery_model m ON m.component_type_id = t.id
                         WHERE p.id = ANY (?)
                        """)
                .param(partIds.toArray(UUID[]::new))
                .query(row -> {
                    PartFacts part = facts(row);
                    found.put(part.id(), part);
                });
        return found;
    }

    private static PartFacts facts(ResultSet row) throws SQLException {
        Timestamp[] changed = (Timestamp[]) row.getArray(8).getArray();
        Integer[] cycles = (Integer[]) row.getArray(9).getArray();
        NavigableMap<Instant, Integer> electronics = new TreeMap<>();
        for (int i = 0; i < changed.length; i++) electronics.put(changed[i].toInstant(), cycles[i]);
        return new PartFacts(
                row.getObject(1, UUID.class),
                row.getString(2),
                row.getObject(3, UUID.class),
                row.getString(4),
                row.getTimestamp(5).toInstant(),
                row.getObject(6, LocalDate.class),
                row.getBigDecimal(7),
                electronics);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public PartFacts inHand(UUID partId) {
        PartFacts part = get(partId);
        record Place(boolean mine, boolean here, String holder, boolean retired) {}
        Place place =
                jdbc.sql(
                                """
                                SELECT is_my_part(p.id, false), c.holder_organisation_id = app_organisation(), organisation_name(c.holder_organisation_id), p.status = 'RETIRED'
                                  FROM component_instance p LEFT JOIN LATERAL custody_of_part(p.id) c ON true WHERE p.id = ? AND is_my_part(p.id)
                                """)
                        .param(partId)
                        .query((r, n) ->
                                new Place(
                                        r.getBoolean(1),
                                        r.getBoolean(2),
                                        r.getString(3),
                                        r.getBoolean(4)))
                        .optional()
                        .orElseThrow(() -> Refusal.notFound("This part"));
        if (!place.mine())
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING,
                    "Your organisation may see this part. Only its owner and whoever has it in hand can put it into a drone.");
        if (place.retired())
            throw Refusal.of(
                    ErrorCode.PART_NOT_AVAILABLE, "partId", part.code() + " is out of use.");
        if (!place.here())
            throw Refusal.of(
                    ErrorCode.PART_NOT_AVAILABLE,
                    "partId",
                    "%s is with %s. Say first that it is back."
                            .formatted(part.code(), place.holder()));
        return part;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public PartFacts forTesting(UUID partId) {
        return forTesting(List.of(partId)).get(partId);
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<UUID, PartFacts> forTesting(Collection<UUID> partIds) {
        Map<UUID, PartFacts> found = get(partIds);
        // Everybody waits in the same order, so no two of them wait for each other.
        UUID[] parts = partIds.stream().distinct().sorted().toArray(UUID[]::new);
        if (found.size() < parts.length) throw Refusal.notFound("This part");
        int allowed =
                jdbc.sql("SELECT count(*) FROM my_testable_parts() AS mine WHERE mine = ANY (?)")
                        .param(parts)
                        .query(Integer.class)
                        .single();
        if (allowed < parts.length)
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING,
                    "Your organisation may see this part, but it may not add tests to it. Ask the owner to share it with that right.");
        jdbc.sql(
                        "SELECT pg_advisory_xact_lock(hashtextextended('part ' || part, 0)) FROM unnest(CAST(? AS uuid[])) AS part")
                .param(parts)
                .query(row -> {});
        return found;
    }
}
