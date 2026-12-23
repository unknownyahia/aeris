package aeris.operations.application;

import aeris.evidence.api.FileKeeper;
import aeris.operations.internal.Neighbours;
import aeris.operations.internal.NightDatabase;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import java.io.IOException;
import java.nio.file.FileStore;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.health.actuate.endpoint.HealthEndpoint;
import org.springframework.boot.health.contributor.Status;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** Everything that AERIS watches about itself. What each alert means stands in docs/operations.md. */
@Configuration
class Rules {
    private static final Duration TWO_MINUTES = Duration.ofMinutes(2);

    private static Rule rule(String name, Duration patience, Check check) {
        return new Rule() {
            @Override
            public String name() {
                return name;
            }

            @Override
            public Duration patience() {
                return patience;
            }

            @Override
            public Optional<String> wrong(Instant now) {
                return check.wrong(now);
            }
        };
    }

    @FunctionalInterface
    interface Check {
        Optional<String> wrong(Instant now);
    }

    @Bean
    Rule notReady(HealthEndpoint health) {
        return rule(
                "not-ready",
                TWO_MINUTES,
                now ->
                        ready(health)
                                ? Optional.empty()
                                : Optional.of(
                                        "The backend cannot work: the database or the sign-in service does not answer."));
    }

    /** The website needs the backend, so while the backend is not ready, this says nothing about the website. */
    @Bean
    Rule websiteNotReady(
            HealthEndpoint health,
            Neighbours neighbours,
            @Value("${aeris.watch.website:}") String address) {
        return rule(
                "website-not-ready",
                TWO_MINUTES,
                now -> {
                    if (address.isBlank() || neighbours.ready(address)) return Optional.empty();
                    if (!ready(health)) throw new Rule.CannotTell();
                    return Optional.of("The website cannot work, or it does not answer.");
                });
    }

    private static boolean ready(HealthEndpoint health) {
        return Status.UP.equals(health.healthForPath("ready").getStatus());
    }

    /** More than one of a hundred requests failed in the last five minutes. A handful of requests says nothing yet. */
    @Bean
    Rule errors(MeterRegistry numbers) {
        record Seen(Instant at, long all, long failed) {}
        Deque<Seen> seen = new ArrayDeque<>();
        return rule(
                "errors",
                Duration.ZERO,
                now -> {
                    long all = 0;
                    long failed = 0;
                    for (Timer timer : numbers.find("http.server.requests").timers()) {
                        all += timer.count();
                        if ("SERVER_ERROR".equals(timer.getId().getTag("outcome")))
                            failed += timer.count();
                    }
                    seen.addLast(new Seen(now, all, failed));
                    while (seen.size() > 1
                            && seen.peekFirst().at().isBefore(now.minus(Duration.ofMinutes(5))))
                        seen.removeFirst();
                    long requests = all - seen.peekFirst().all();
                    long wrong = failed - seen.peekFirst().failed();
                    return requests >= 50 && wrong * 100 > requests
                            ? Optional.of(
                                    wrong
                                            + " of "
                                            + requests
                                            + " requests failed in the last five minutes.")
                            : Optional.empty();
                });
    }

    @Bean
    Rule disk(@Value("${aeris.watch.folders:${aeris.checkpoint.directory}}") List<Path> folders) {
        return rule(
                "disk-full",
                Duration.ZERO,
                now -> folders.stream().map(Rules::full).flatMap(Optional::stream).findFirst());
    }

    private static Optional<String> full(Path folder) {
        try {
            if (!Files.exists(folder)) return Optional.empty();
            FileStore disk = Files.getFileStore(folder);
            // As "df" counts: some systems keep a part of the disk for themselves.
            long taken = disk.getTotalSpace() - disk.getUnallocatedSpace();
            long free = disk.getUsableSpace();
            long used = taken + free == 0 ? 0 : Math.round(100.0 * taken / (taken + free));
            return used >= 80
                    ? Optional.of(
                            "The disk is "
                                    + used
                                    + "% full. "
                                    + free / 1_000_000_000
                                    + " GB are left.")
                    : Optional.empty();
        } catch (IOException problem) {
            return Optional.of("The folder " + folder.getFileName() + " cannot be read.");
        }
    }

    /** The demo holds nothing that anybody would miss, so it needs no backup. */
    @Bean
    Rule backup(NightDatabase database, @Value("${aeris.watch.backup:true}") boolean wanted) {
        return rule(
                "no-backup",
                Duration.ZERO,
                now -> {
                    if (!wanted) return Optional.empty();
                    Instant last =
                            database.in(jdbc ->
                                    jdbc.sql(
                                                    """
                                                    SELECT coalesce((SELECT max(finished_at) FROM background_job WHERE name = 'backup'),
                                                                    (SELECT min(taken_at) FROM history_checkpoint), clock_timestamp())
                                                    """)
                                            .query((r, n) -> r.getTimestamp(1).toInstant())
                                            .single());
                    long hours = Duration.between(last, now).toHours();
                    return hours >= 26
                            ? Optional.of("There has been no backup for " + hours + " hours.")
                            : Optional.empty();
                });
    }

    /** A scanner that learns nothing new misses new viruses, and nobody would notice. */
    @Bean
    Rule scannerWorks(FileKeeper files) {
        return rule(
                "virus-scanner",
                Duration.ofMinutes(10),
                now -> {
                    if (!files.hasScanner()) return Optional.empty();
                    Optional<Instant> learned = files.scannerKnowledge();
                    if (learned.isEmpty())
                        return Optional.of(
                                "The virus scanner does not answer. New files wait until it does.");
                    long days = Duration.between(learned.get(), now).toDays();
                    return days > 7
                            ? Optional.of(
                                    "The virus scanner has learned nothing new for "
                                            + days
                                            + " days. It needs the internet for that.")
                            : Optional.empty();
                });
    }

    /** Every further history that is broken is news. */
    @Bean
    Rule brokenHistory(NightDatabase database) {
        return new Rule() {
            @Override
            public String name() {
                return "broken-history";
            }

            @Override
            public String about(String detail) {
                return detail;
            }

            @Override
            public Optional<String> wrong(Instant now) {
                long broken =
                        database.in(jdbc ->
                                jdbc.sql("SELECT count(DISTINCT asset_id) FROM history_alarm")
                                        .query(Long.class)
                                        .single());
                return broken == 0
                        ? Optional.empty()
                        : Optional.of(
                                broken
                                        + (broken == 1 ? " history was" : " histories were")
                                        + " changed outside AERIS.");
            }
        };
    }
}
