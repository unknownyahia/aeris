package aeris.operations.application;

import aeris.operations.internal.NightDatabase;
import aeris.shared.Days;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/**
 * Runs every nightly job once per night. It looks every ten minutes, so a computer that was off at night catches up as
 * soon as it is on again. With two servers, whoever writes the night into the row of the job does the work.
 */
@Service
public class NightShift {
    private static final Logger LOG = LoggerFactory.getLogger(NightShift.class);

    /** The night of a day begins at two in the morning. */
    private static final Duration BEGINS = Duration.ofHours(2);

    private final NightDatabase database;
    private final List<NightJob> jobs;
    private final Clock clock;

    NightShift(NightDatabase database, List<NightJob> jobs, Clock clock) {
        this.database = database;
        this.jobs = jobs;
        this.clock = clock;
    }

    /** The night that has begun last. */
    public LocalDate night() {
        return Days.of(clock.instant().minus(BEGINS));
    }

    /** Tries every job. A job that fails is tried again later, and never stops the others. */
    public void run() {
        LocalDate night = night();
        for (NightJob job : jobs) {
            try {
                Optional<Taken> taken = take(job, night);
                if (taken.isEmpty()) continue;
                String said = job.work(night, taken.get().lastDone());
                finished(job, night, said);
                LOG.info("Night job {} for {}: {}", job.name(), night, said);
            } catch (RuntimeException problem) {
                LOG.error("Night job {} for {} failed", job.name(), night, problem);
            }
        }
    }

    private record Taken(LocalDate lastDone) {}

    /** Takes the job, unless it is done for this night or another server began it less than an hour ago. */
    private Optional<Taken> take(NightJob job, LocalDate night) {
        return database.in(jdbc ->
                jdbc.sql(
                                """
                                INSERT INTO background_job (name, night) VALUES (?, ?) ON CONFLICT (name) DO UPDATE
                                   SET night = excluded.night, started_at = clock_timestamp(), finished_at = NULL, said = NULL
                                 WHERE background_job.night < excluded.night
                                    OR (background_job.finished_at IS NULL AND background_job.started_at < clock_timestamp() - interval '1 hour')
                                RETURNING done_until
                                """)
                        .params(job.name(), night)
                        .query((r, n) -> new Taken(r.getObject(1, LocalDate.class)))
                        .optional());
    }

    private void finished(NightJob job, LocalDate night, String said) {
        database.in(jdbc ->
                jdbc.sql(
                                "UPDATE background_job SET finished_at = clock_timestamp(), said = ?, done_until = night WHERE name = ? AND night = ?")
                        .params(said, job.name(), night)
                        .update());
    }

    /** The clock of the night shift. Tests switch it off and call `run` themselves. */
    @Service
    @ConditionalOnProperty(name = "aeris.night-jobs", havingValue = "true", matchIfMissing = true)
    static class Bell {
        private final NightShift shift;

        Bell(NightShift shift) {
            this.shift = shift;
        }

        @Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT10M")
        void ring() {
            shift.run();
        }
    }
}
