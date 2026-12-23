package aeris.views.application;

import aeris.decisions.api.Route;
import aeris.identity.api.Access;
import aeris.identity.api.Permission;
import aeris.shared.Days;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** A year of the own organisation in numbers. Counted from the records every time, so a number never differs from its list. */
@Service
public class ReportViews {
    /** @param worse also what failed in use */
    public record Turned(
            Route route, int asExpected, int better, int worse, int notCarriedOut, int open) {}

    /**
     * @param added tests of this year, without the corrections themselves
     * @param files files that were taken back as a whole. Their tests are in none of the other numbers
     */
    public record Tests(int added, int corrected, int takenBack, int files) {}

    public record Reason(String reason, int tests) {}

    public record Numbers(
            int year, Integer firstYear, List<Turned> routes, Tests tests, List<Reason> reasons) {}

    private final JdbcClient jdbc;
    private final Access access;
    private final Clock clock;

    ReportViews(JdbcClient jdbc, Access access, Clock clock) {
        this.jdbc = jdbc;
        this.access = access;
        this.clock = clock;
    }

    /**
     * The own capacity and resistance tests of a year that are no corrections, and what happened to them. A hundred tests of
     * one wrong file would say nothing about how people test.
     */
    private static final String TESTS =
            """
             FROM evidence e LEFT JOIN evidence n ON n.corrects_evidence_id = e.id LEFT JOIN evidence_withdrawal w ON w.evidence_id = e.id
            WHERE e.organisation_id = app_organisation() AND e.kind IN ('CAPACITY_TEST', 'RESISTANCE_TEST') AND e.corrects_evidence_id IS NULL
              AND e.recorded_at >= :from AND e.recorded_at < :until AND e.id NOT IN (SELECT tests_gone_with_a_file())
            """;

    @Transactional(readOnly = true)
    public Numbers numbers(Integer asked) {
        access.require(Permission.READ);
        int year = asked == null ? Days.of(clock.instant()).getYear() : asked;
        return new Numbers(year, firstYear(), routes(year), tests(year), reasons(year));
    }

    private JdbcClient.StatementSpec of(int year, String sql) {
        return jdbc.sql(sql).param("from", start(year)).param("until", start(year + 1));
    }

    private static Timestamp start(int year) {
        return Timestamp.from(LocalDate.of(year, 1, 1).atStartOfDay(Days.ZONE).toInstant());
    }

    private Integer firstYear() {
        return jdbc.sql(
                        """
                        SELECT extract(year FROM least((SELECT min(decided_at) FROM decision WHERE organisation_id = app_organisation()),
                                                       (SELECT min(recorded_at) FROM evidence WHERE organisation_id = app_organisation())) AT TIME ZONE 'Asia/Qatar')::integer
                        """)
                .query((r, n) -> r.getObject(1, Integer.class))
                .list()
                .getFirst();
    }

    private List<Turned> routes(int year) {
        return of(
                        year,
                        """
                        SELECT d.route, count(*) FILTER (WHERE o.outcome = 'AS_EXPECTED'), count(*) FILTER (WHERE o.outcome = 'BETTER'), count(*) FILTER (WHERE o.outcome IN ('WORSE', 'FAILED_IN_USE')),
                               count(*) FILTER (WHERE o.outcome = 'NOT_CARRIED_OUT'), count(*) FILTER (WHERE o.outcome IS NULL)
                          FROM decision d LEFT JOIN LATERAL (SELECT x.outcome FROM decision_outcome x WHERE x.decision_id = d.id ORDER BY x.recorded_at DESC, x.id DESC LIMIT 1) o ON true
                         WHERE d.organisation_id = app_organisation() AND d.decided_at >= :from AND d.decided_at < :until AND NOT EXISTS (SELECT 1 FROM decision n WHERE n.replaces_decision_id = d.id)
                         GROUP BY d.route ORDER BY count(*) DESC, d.route
                        """)
                .query((r, n) ->
                        new Turned(
                                Route.valueOf(r.getString(1)),
                                r.getInt(2),
                                r.getInt(3),
                                r.getInt(4),
                                r.getInt(5),
                                r.getInt(6)))
                .list();
    }

    private Tests tests(int year) {
        return of(
                        year,
                        """
                        SELECT count(DISTINCT e.id), count(DISTINCT e.id) FILTER (WHERE n.id IS NOT NULL), count(DISTINCT e.id) FILTER (WHERE w.id IS NOT NULL),
                               (SELECT count(*) FROM import_batch b WHERE b.organisation_id = app_organisation() AND b.status = 'TAKEN_BACK' AND b.finished_at >= :from AND b.finished_at < :until)
                        """
                                + TESTS)
                .query((r, n) -> new Tests(r.getInt(1), r.getInt(2), r.getInt(3), r.getInt(4)))
                .single();
    }

    /** The same reason in capital letters, or with a full stop at the end, is the same reason. */
    private List<Reason> reasons(int year) {
        return of(
                        year,
                        "SELECT min(x.reason), count(*) FROM (SELECT DISTINCT e.id, btrim(coalesce(n.correction_reason, w.reason), ' .') AS reason "
                                + TESTS
                                + " AND (n.id IS NOT NULL OR w.id IS NOT NULL)) x GROUP BY lower(x.reason) ORDER BY count(*) DESC, 1 LIMIT 10")
                .query((r, n) -> new Reason(r.getString(1), r.getInt(2)))
                .list();
    }
}
