package aeris.flight.application;

import aeris.flight.api.LegBegan;
import aeris.identity.api.ActorScope;
import java.time.Instant;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Wakes a flight up at the moment when one of its legs is over. Each leg says at its beginning when that is, so nobody has
 * to look every second.
 */
@Component
class FlightClock {
    private static final Logger LOG = LoggerFactory.getLogger(FlightClock.class);
    private final FlightService flights;
    private final ActorScope scope;
    private final TaskScheduler scheduler;

    FlightClock(FlightService flights, ActorScope scope, TaskScheduler scheduler) {
        this.flights = flights;
        this.scope = scope;
        this.scheduler = scheduler;
    }

    /** Drones that were in the air when AERIS was switched off fly on, or have landed in the meantime. */
    @EventListener(ApplicationReadyEvent.class)
    void begin() {
        flights.inTheAir().forEach(due -> wake(due.drone(), due.until()));
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void on(LegBegan began) {
        if (began.leg().until() != null) wake(began.drone(), began.leg().until());
    }

    /** When the pilot does something before that, the flight has another leg by then, and nothing happens. */
    private void wake(UUID drone, Instant at) {
        scheduler.schedule(() -> goOn(drone, at), at);
    }

    private void goOn(UUID drone, Instant due) {
        try {
            scope.asOwnerOf(drone, () -> flights.goOn(drone, due));
        } catch (RuntimeException problem) {
            LOG.error("A simulated flight could not go on", problem);
            wake(drone, Instant.now().plusSeconds(5));
        }
    }
}
