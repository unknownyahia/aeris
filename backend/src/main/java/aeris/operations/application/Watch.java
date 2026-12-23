package aeris.operations.application;

import aeris.operations.internal.AlertPost;
import aeris.operations.internal.NightDatabase;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Looks at AERIS once a minute, writes down whether it was ready, and tells somebody when something is wrong: once when
 * it begins and once when it is over. What was told is kept in the database, so a restart does not repeat it. When the
 * database is the problem, the memory of this program has to do.
 */
@Service
public class Watch {
    private static final Logger LOG = LoggerFactory.getLogger(Watch.class);

    /** `told` is what somebody has heard about it, or nothing as long as nobody has. */
    private record Problem(Instant since, String told) {}

    private final List<Rule> rules;
    private final NightDatabase database;
    private final AlertPost post;
    private final Clock clock;
    private final Map<String, Problem> open = new HashMap<>();
    private final Map<String, Double> numbers = new ConcurrentHashMap<>();
    private boolean remembered;

    /** Minutes that could not be written down yet, because the database did not answer. */
    private int minutesReady;

    private int minutesNotReady;

    Watch(
            List<Rule> rules,
            NightDatabase database,
            AlertPost post,
            Clock clock,
            MeterRegistry registry) {
        this.rules = rules;
        this.database = database;
        this.post = post;
        this.clock = clock;
        for (String name : List.of("aeris.backup.age", "aeris.checkpoint.age", "aeris.open.alerts"))
            Gauge.builder(name, () -> numbers.getOrDefault(name, Double.NaN))
                    .baseUnit(name.endsWith("age") ? "seconds" : null)
                    .register(registry);
    }

    /** One look. */
    public synchronized void look() {
        Instant now = clock.instant();
        remember();
        for (Rule rule : rules) {
            Optional<String> wrong;
            try {
                wrong = rule.wrong(now);
            } catch (Rule.CannotTell nothing) {
                continue;
            } catch (RuntimeException problem) {
                // A rule that cannot look says nothing. "not-ready" covers the reason.
                LOG.warn("The rule {} could not look: {}", rule.name(), problem.getMessage());
                continue;
            }
            if (wrong.isPresent()) begin(rule, wrong.get(), now);
            else end(rule, now);
        }
        writeDown(now);
    }

    private void begin(Rule rule, String detail, Instant now) {
        Problem problem = open.computeIfAbsent(rule.name(), name -> new Problem(now, null));
        if (Duration.between(problem.since(), now).compareTo(rule.patience()) < 0) return;
        String about = rule.about(detail);
        if (about.equals(problem.told())) return;
        if (!post.send(rule.name(), false, detail, problem.since())) return; // again in a minute
        open.put(rule.name(), new Problem(problem.since(), about));
        save(
                """
                INSERT INTO system_alert (rule, detail, about, since, told_at) VALUES (?, ?, ?, ?, clock_timestamp())
                ON CONFLICT (rule) WHERE over_at IS NULL DO UPDATE SET detail = excluded.detail, about = excluded.about, told_at = excluded.told_at
                """,
                rule.name(),
                detail,
                about,
                Timestamp.from(problem.since()));
    }

    private void end(Rule rule, Instant now) {
        Problem problem = open.get(rule.name());
        if (problem == null) return;
        if (problem.told() != null) {
            long minutes = Math.max(1, Duration.between(problem.since(), now).toMinutes());
            if (!post.send(
                    rule.name(), true, "It lasted " + minutes + " minutes.", problem.since()))
                return;
            save(
                    "UPDATE system_alert SET over_at = greatest(since, clock_timestamp()) WHERE rule = ? AND over_at IS NULL",
                    rule.name());
        }
        open.remove(rule.name());
    }

    /** After a restart: what was told before is not told again. */
    private void remember() {
        if (remembered) return;
        try {
            database.in(jdbc ->
                            jdbc.sql(
                                            "SELECT rule, since, about FROM system_alert WHERE over_at IS NULL")
                                    .query((r, n) ->
                                            Map.entry(
                                                    r.getString(1),
                                                    new Problem(
                                                            r.getTimestamp(2).toInstant(),
                                                            r.getString(3))))
                                    .list())
                    .forEach(e -> open.putIfAbsent(e.getKey(), e.getValue()));
            remembered = true;
        } catch (RuntimeException problem) {
            LOG.debug("The open alerts could not be read yet");
        }
    }

    private void writeDown(Instant now) {
        numbers.put("aeris.open.alerts", (double) open.size());
        if (open.containsKey("not-ready") || open.containsKey("website-not-ready"))
            minutesNotReady++;
        else minutesReady++;
        boolean saved =
                save(
                        """
                        INSERT INTO uptime_day AS u (day, minutes_ready, minutes_not_ready, last_minute)
                        VALUES ((clock_timestamp() AT TIME ZONE 'Asia/Qatar')::date, ?, ?, date_trunc('minute', clock_timestamp()))
                        ON CONFLICT (day) DO UPDATE SET minutes_ready = u.minutes_ready + excluded.minutes_ready,
                            minutes_not_ready = u.minutes_not_ready + excluded.minutes_not_ready, last_minute = excluded.last_minute
                         WHERE u.last_minute < excluded.last_minute
                        """,
                        minutesReady,
                        minutesNotReady);
        if (saved) minutesReady = minutesNotReady = 0;
        try {
            database.in(jdbc -> {
                age(
                        jdbc,
                        "aeris.backup.age",
                        "SELECT max(finished_at) FROM background_job WHERE name = 'backup'",
                        now);
                age(
                        jdbc,
                        "aeris.checkpoint.age",
                        "SELECT max(stored_outside_at) FROM history_checkpoint",
                        now);
                return null;
            });
        } catch (RuntimeException problem) {
            LOG.debug("The numbers could not be read");
        }
    }

    private void age(JdbcClient jdbc, String name, String question, Instant now) {
        Optional<Timestamp> at =
                jdbc.sql(question).query((r, n) -> Optional.ofNullable(r.getTimestamp(1))).single();
        numbers.put(
                name,
                at.map(t -> Duration.between(t.toInstant(), now).toMillis() / 1000.0)
                        .orElse(Double.NaN));
    }

    private boolean save(String sql, Object... values) {
        try {
            database.in(jdbc -> jdbc.sql(sql).params(values).update());
            return true;
        } catch (RuntimeException problem) {
            LOG.debug("The watch could not write down its look");
            return false;
        }
    }

    /** Tests switch this off and call `look` themselves. */
    @Service
    @ConditionalOnProperty(
            name = "aeris.watch.enabled",
            havingValue = "true",
            matchIfMissing = true)
    static class Rounds {
        private final Watch watch;

        Rounds(Watch watch) {
            this.watch = watch;
        }

        @Scheduled(initialDelayString = "PT90S", fixedRateString = "PT1M")
        void round() {
            watch.look();
        }
    }
}
