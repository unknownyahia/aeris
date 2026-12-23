package aeris.decisions.internal;

import aeris.decisions.api.Lesson;
import aeris.decisions.api.Lesson.Earlier;
import aeris.decisions.api.Lesson.Named;
import aeris.decisions.api.Lesson.Test;
import aeris.decisions.domain.Slips;
import aeris.decisions.domain.Slips.Found;
import aeris.decisions.domain.Slips.Slip;
import aeris.decisions.domain.Slips.With;
import aeris.identity.api.PersonShort;
import aeris.shared.UuidV7;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Slips that came again, and what people learned from them. */
@Repository
public class LessonStore {
    private final JdbcClient jdbc;

    LessonStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Every test of this organisation that was put right or taken back since then. A whole file counts once, with its first test. */
    private static final String SLIPS =
            """
            SELECT w.id, w.component_instance_id, w.observed_at, w.source_id, w.recorded_by, x.reason, x.at FROM evidence w JOIN (
                   SELECT c.corrects_evidence_id AS id, c.correction_reason AS reason, c.recorded_at AS at FROM evidence c WHERE c.organisation_id = app_organisation() AND c.corrects_evidence_id IS NOT NULL
                   UNION ALL SELECT t.evidence_id, t.reason, t.withdrawn_at FROM evidence_withdrawal t WHERE t.organisation_id = app_organisation() AND t.evidence_id NOT IN (SELECT tests_gone_with_a_file())
                   UNION ALL SELECT (SELECT f.evidence_id FROM evidence_import f WHERE f.import_batch_id = b.id ORDER BY f.row_number LIMIT 1), b.taken_back_reason, b.taken_back_at
                     FROM import_batch b WHERE b.organisation_id = app_organisation() AND b.status = 'TAKEN_BACK') x ON x.id = w.id
             WHERE w.kind IN ('CAPACITY_TEST', 'RESISTANCE_TEST') AND x.at >= ?
            """;

    private static Slip slip(ResultSet r, int n) throws SQLException {
        return new Slip(
                r.getObject("id", UUID.class),
                r.getObject("source_id", UUID.class),
                r.getObject("recorded_by", UUID.class),
                r.getString("reason"),
                r.getTimestamp("at").toInstant());
    }

    public List<Slip> slips(Instant now) {
        return jdbc.sql(SLIPS + " ORDER BY x.at, w.id")
                .param(Timestamp.from(now.minus(Duration.ofDays(Slips.DAYS))))
                .query(LessonStore::slip)
                .list();
    }

    public List<Slips.Lesson> known() {
        return jdbc.sql(
                        """
                        SELECT l.id, l.source_id, l.person_id, l.slip, l.answered_at, EXISTS (SELECT 1 FROM lesson n WHERE n.earlier_lesson_id = l.id) FROM lesson l ORDER BY l.opened_at
                        """)
                .query((r, n) ->
                        new Slips.Lesson(
                                r.getObject(1, UUID.class),
                                new With(r.getObject(2, UUID.class), r.getObject(3, UUID.class)),
                                r.getString(4),
                                r.getTimestamp(5) == null ? null : r.getTimestamp(5).toInstant(),
                                r.getBoolean(6)))
                .list();
    }

    /** One question and one to-do. Of two servers that find it at the same moment, one writes it down. */
    public boolean open(Found found) {
        UUID id = UuidV7.generate();
        boolean added =
                jdbc.sql(
                                        """
                                        INSERT INTO lesson (id, organisation_id, source_id, person_id, slip, since, earlier_lesson_id)
                                        VALUES (?, app_organisation(), ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING
                                        """)
                                .params(
                                        Arrays.asList(
                                                id,
                                                found.with().source(),
                                                found.with().person(),
                                                found.reason(),
                                                Timestamp.from(found.since()),
                                                found.earlier()))
                                .update()
                        == 1;
        if (added)
            jdbc.sql(
                            "INSERT INTO work_item (id, organisation_id, lesson_id, kind) VALUES (?, app_organisation(), ?, 'SAME_SLIP')")
                    .params(UuidV7.generate(), id)
                    .update();
        return added;
    }

    private static final String LESSON =
            """
            SELECT l.id, l.slip, l.since, l.opened_at, l.cause, l.change, l.answered_at, s.id AS source_id, s.name AS source, p.id AS person_id, p.display_name AS person,
                   a.id AS answered_by, a.display_name AS answered_name, e.id AS earlier, e.cause AS earlier_cause, e.change AS earlier_change, e.answered_at AS earlier_at
              FROM lesson l LEFT JOIN evidence_source s ON s.id = l.source_id LEFT JOIN person p ON p.id = l.person_id LEFT JOIN person a ON a.id = l.answered_by
              LEFT JOIN lesson e ON e.id = l.earlier_lesson_id
            """;

    public Optional<Lesson> get(UUID id) {
        return jdbc.sql(LESSON + " WHERE l.id = ?").param(id).query(this::lesson).optional();
    }

    /** The open ones first, then the newest answers. */
    public List<Lesson> all() {
        return jdbc.sql(
                        LESSON
                                + " ORDER BY l.answered_at IS NOT NULL, l.answered_at DESC, l.opened_at DESC, l.id LIMIT 100")
                .query(this::lesson)
                .list();
    }

    private Lesson lesson(ResultSet r, int n) throws SQLException {
        UUID source = r.getObject("source_id", UUID.class);
        UUID person = r.getObject("person_id", UUID.class);
        UUID by = r.getObject("answered_by", UUID.class);
        UUID earlier = r.getObject("earlier", UUID.class);
        Timestamp answered = r.getTimestamp("answered_at");
        String slip = r.getString("slip");
        return new Lesson(
                r.getObject("id", UUID.class),
                slip,
                source == null ? null : new Named(source, r.getString("source")),
                person == null ? null : new PersonShort(person, r.getString("person")),
                tests(slip, new With(source, person), r.getTimestamp("since"), answered),
                r.getTimestamp("opened_at").toInstant(),
                earlier == null
                        ? null
                        : new Earlier(
                                earlier,
                                r.getString("earlier_cause"),
                                r.getString("earlier_change"),
                                r.getTimestamp("earlier_at").toInstant()),
                r.getString("cause"),
                r.getString("change"),
                by == null ? null : new PersonShort(by, r.getString("answered_name")),
                answered == null ? null : answered.toInstant());
    }

    private record Wrong(Slip slip, Test test) {}

    private List<Test> tests(String reason, With with, Timestamp since, Timestamp until) {
        return jdbc
                .sql(
                        "SELECT z.*, c.public_code FROM ("
                                + SLIPS
                                + ") z JOIN component_instance c ON c.id = z.component_instance_id ORDER BY z.at DESC LIMIT 200")
                .param(since)
                .query((r, n) ->
                        new Wrong(
                                slip(r, n),
                                new Test(
                                        r.getObject("id", UUID.class),
                                        r.getObject("component_instance_id", UUID.class),
                                        r.getString("public_code"),
                                        r.getTimestamp("observed_at").toInstant(),
                                        r.getTimestamp("at").toInstant())))
                .list()
                .stream()
                .filter(w -> Slips.belongs(w.slip(), with, reason))
                .filter(w -> until == null || !w.slip().correctedAt().isAfter(until.toInstant()))
                .map(Wrong::test)
                .limit(20)
                .toList();
    }

    public void answer(UUID id, String cause, String change) {
        jdbc.sql(
                        "UPDATE lesson SET cause = ?, change = ?, answered_by = app_person(), answered_at = clock_timestamp() WHERE id = ?")
                .params(cause, change, id)
                .update();
        jdbc.sql(
                        "UPDATE work_item SET status = 'DONE', closed_at = clock_timestamp(), closed_by = app_person() WHERE lesson_id = ? AND status = 'OPEN'")
                .param(id)
                .update();
    }
}
