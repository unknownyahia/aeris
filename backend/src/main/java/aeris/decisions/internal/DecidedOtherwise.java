package aeris.decisions.internal;

import aeris.decisions.api.Route;
import aeris.drones.api.Objections;
import aeris.shared.Days;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Somebody decided that a battery goes to the recycler, and a week later it lies on the shelf. It must not fly again. */
@Component
class DecidedOtherwise implements Objections {
    private static final DateTimeFormatter DAY =
            DateTimeFormatter.ofPattern("d MMMM uuuu", Locale.ENGLISH);
    private final JdbcClient jdbc;

    DecidedOtherwise(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    private record Last(String code, Route route, Instant at) {}

    @Override
    public Optional<String> against(UUID part) {
        return jdbc.sql(
                        """
                        SELECT p.public_code, d.route, d.decided_at FROM decision d JOIN component_instance p ON p.id = d.component_instance_id
                         WHERE d.component_instance_id = ? AND d.organisation_id = app_organisation() AND NOT EXISTS (SELECT 1 FROM decision n WHERE n.replaces_decision_id = d.id)
                         ORDER BY d.decided_at DESC, d.id DESC LIMIT 1
                        """)
                .param(part)
                .query((r, n) ->
                        new Last(
                                r.getString(1),
                                Route.valueOf(r.getString(2)),
                                r.getTimestamp(3).toInstant()))
                .optional()
                .filter(last -> last.route() == Route.RECYCLE || last.route() == Route.HARVEST)
                .map(last ->
                        "%s shall %s. That was decided on %s. Whoever may decide can change that first."
                                .formatted(
                                        last.code(),
                                        last.route() == Route.RECYCLE
                                                ? "be recycled"
                                                : "be taken apart for its cells",
                                        DAY.format(Days.of(last.at()))));
    }
}
