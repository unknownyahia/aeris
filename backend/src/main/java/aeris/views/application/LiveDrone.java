package aeris.views.application;

import aeris.drones.api.PlacesChanged;
import aeris.evidence.api.TestsStored;
import aeris.evidence.api.TestsTakenBack;
import aeris.flight.api.Flights;
import aeris.flight.api.LegBegan;
import aeris.flight.api.LegNews;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Tells everybody who looks at a drone what happens to it, as soon as it has happened: somebody swaps its battery, a test
 * comes in, or it flies in the simulation. Each listener has a thread of its own that costs next to nothing (a virtual
 * one), so somebody with a bad connection holds up nobody else.
 */
@Component
public class LiveDrone {
    /**
     * Something is sent at least so often. Programs in between close a line on which nothing happens, and a page that
     * hears nothing for longer knows that its line is broken (website/src/twin/live.ts).
     */
    private static final Duration SIGN_OF_LIFE = Duration.ofSeconds(15);

    private static final int MOST = 200;

    /** Nobody looks at more drones than that at the same time. */
    private static final int OF_ONE = 20;

    /** Nobody falls behind so far. Whoever does begins anew, with what is true then. */
    private static final int ROOM = 100;

    /** What is in the drone, or what is known about it, is different now. The page reads it again. */
    public record Changed(Instant now) {}

    /** Nothing new. */
    public record Here(Instant now) {}

    private record News(String name, Object data) {}

    /** `ours`: only people of the same organisation learn who flies. */
    private record Listener(
            UUID drone, String person, boolean ours, BlockingQueue<News> news, Thread thread) {}

    private final Set<Listener> listeners = ConcurrentHashMap.newKeySet();
    private final Flights flights;
    private final JdbcClient jdbc;
    private final TransactionTemplate look;
    private final Clock clock;

    /** After this time the browser asks again. So a permission that was taken away ends here, too. */
    private final Duration longest;

    LiveDrone(
            Flights flights,
            JdbcClient jdbc,
            PlatformTransactionManager transactions,
            Clock clock,
            @Value("${aeris.live.longest:PT2M}") Duration longest) {
        this.flights = flights;
        this.jdbc = jdbc;
        this.look = new TransactionTemplate(transactions);
        look.setReadOnly(true);
        // It begins when another transaction has just ended.
        look.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.clock = clock;
        this.longest = longest;
    }

    /** @param person who listens. Only for counting */
    public SseEmitter listen(UUID drone, String person) throws IOException {
        boolean ours = flights.look(drone).ours();
        long mine = listeners.stream().filter(l -> l.person().equals(person)).count();
        if (listeners.size() >= MOST || mine >= OF_ONE)
            throw Refusal.of(
                    ErrorCode.TOO_MANY_REQUESTS, "Too many pages are looking. Close some of them.");
        SseEmitter line = new SseEmitter(longest.plusSeconds(30).toMillis());
        BlockingQueue<News> news = new LinkedBlockingQueue<>(ROOM);
        Listener[] me = new Listener[1];
        Thread thread =
                Thread.ofVirtual()
                        .name("live")
                        .unstarted(() -> {
                            try {
                                talk(line, news);
                            } finally {
                                listeners.remove(me[0]);
                            }
                        });
        me[0] = new Listener(drone, person, ours, news, thread);
        // First it listens and then it looks, so nothing in between gets lost. A leg that comes
        // twice does no harm, because it has a number.
        listeners.add(me[0]);
        try {
            // The thread of the request says the first word, together with the head of the answer.
            // If the other thread did, both would write the head at once, and some answers would
            // lose a part of it or never leave.
            line.send(
                    SseEmitter.event()
                            .name("flight")
                            .reconnectTime(1000)
                            .data(flights.look(drone)));
        } catch (IOException | RuntimeException problem) {
            listeners.remove(me[0]);
            throw problem;
        }
        line.onCompletion(thread::interrupt);
        line.onTimeout(thread::interrupt);
        line.onError(problem -> thread.interrupt());
        thread.start();
        return line;
    }

    private void talk(SseEmitter line, BlockingQueue<News> news) {
        // The queue waits by this clock, too. With another one, or in whole milliseconds, a tiny
        // part of the time was left over, and the last word came twice.
        long end = System.nanoTime() + longest.toNanos();
        try {
            for (long left = longest.toNanos(); left > 0; left = end - System.nanoTime()) {
                News next = news.poll(Math.min(left, SIGN_OF_LIFE.toNanos()), TimeUnit.NANOSECONDS);
                if (next == null) next = new News("here", new Here(now()));
                line.send(SseEmitter.event().name(next.name()).data(next.data()));
            }
            line.complete();
        } catch (InterruptedException over) {
            line.complete();
        } catch (IOException | IllegalStateException gone) {
            // The browser has closed the page. There is nobody left to tell.
        }
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void on(LegBegan began) {
        tell(
                Set.of(began.drone()),
                me ->
                        new News(
                                "leg",
                                new LegNews(
                                        now(),
                                        began.flight(),
                                        me.ours() ? began.pilot() : null,
                                        began.leg())));
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void on(PlacesChanged changed) {
        changed(changed.drones());
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void on(TestsStored stored) {
        aboutParts(stored.tests().stream().map(TestsStored.One::partId).distinct().toList());
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void on(TestsTakenBack takenBack) {
        aboutParts(takenBack.parts());
    }

    /** In which drones are they? Nobody asks when nobody looks. */
    private void aboutParts(Collection<UUID> parts) {
        if (listeners.isEmpty()) return;
        List<UUID> drones =
                look.execute(ignored ->
                        jdbc.sql(
                                        "SELECT DISTINCT drone_id FROM component_installation WHERE component_instance_id = ANY (?) AND valid_to IS NULL")
                                .param(parts.toArray(UUID[]::new))
                                .query(UUID.class)
                                .list());
        changed(drones);
    }

    private void changed(Collection<UUID> drones) {
        tell(drones, me -> new News("changed", new Changed(now())));
    }

    private void tell(Collection<UUID> drones, Function<Listener, News> what) {
        for (Listener listener : listeners)
            if (drones.contains(listener.drone()) && !listener.news().offer(what.apply(listener)))
                listener.thread().interrupt();
    }

    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MILLIS);
    }

    /** Otherwise AERIS would wait for every open page before it stops. */
    @EventListener(ContextClosedEvent.class)
    void end() {
        listeners.forEach(listener -> listener.thread().interrupt());
    }
}
