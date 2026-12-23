package aeris.views.application;

import aeris.identity.api.Access;
import aeris.identity.api.Permission;
import aeris.parts.api.NumberStatus;
import aeris.parts.api.PartNumbers;
import aeris.parts.api.PartNumbers.Match;
import aeris.shared.Refusal;
import aeris.views.application.PartViews.Summary;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Shows the other battery to somebody who types a number, before anything is saved. */
@Service
public class NumberViews {
    public record NumberMatch(Summary part, String scheme, String value, NumberStatus status) {}

    /**
     * @param alike numbers that look nearly the same, for example with O in place of 0: a hint and never a refusal
     * @param elsewhere another organisation has such a part with this number
     */
    public record NumberCheck(List<NumberMatch> same, List<NumberMatch> alike, boolean elsewhere) {}

    private final JdbcClient jdbc;
    private final Access access;
    private final PartNumbers numbers;
    private final PartViews views;

    NumberViews(JdbcClient jdbc, Access access, PartNumbers numbers, PartViews views) {
        this.jdbc = jdbc;
        this.access = access;
        this.numbers = numbers;
        this.views = views;
    }

    @Transactional(readOnly = true)
    public NumberCheck check(UUID type, String value) {
        access.require(Permission.READ);
        if (!jdbc.sql("SELECT EXISTS (SELECT 1 FROM component_type WHERE id = ?)")
                .param(type)
                .query(Boolean.class)
                .single()) throw Refusal.notFound("This part type");
        List<Match> found = numbers.matches(type, value);
        Map<UUID, Summary> parts =
                views.summaries(
                        found.stream()
                                .map(Match::part)
                                .filter(java.util.Objects::nonNull)
                                .distinct()
                                .toList());
        return new NumberCheck(
                shown(found, parts, true),
                shown(found, parts, false),
                found.stream().anyMatch(m -> m.part() == null));
    }

    private static List<NumberMatch> shown(
            List<Match> found, Map<UUID, Summary> parts, boolean same) {
        return found.stream()
                .filter(m -> m.same() == same && parts.containsKey(m.part()))
                .map(m -> new NumberMatch(parts.get(m.part()), m.scheme(), m.value(), m.status()))
                .toList();
    }
}
