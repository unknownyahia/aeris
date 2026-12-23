package aeris.decisions.application;

import aeris.decisions.internal.WorkStore;
import aeris.drones.api.PlacesChanged;
import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.ProtocolSwitchedOn;
import aeris.evidence.api.TestsStored;
import aeris.evidence.api.TestsTakenBack;
import aeris.identity.api.ActorScope;
import aeris.parts.api.RatedCapacityChanged;
import aeris.shared.Portions;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * When to-dos are looked at: right after a test, in the same transaction, and once an hour for everything. The hour finds
 * what comes by itself with time, and what another organisation did to a battery.
 */
@Service
public class WorkRounds {
    private static final Logger LOG = LoggerFactory.getLogger(WorkRounds.class);
    private static final int AT_ONCE = 500;

    private final ActorScope scope;
    private final TransactionTemplate transaction;
    private final WorkStore store;
    private final ToDos toDos;
    private final LessonService lessons;

    WorkRounds(
            ActorScope scope,
            TransactionTemplate transaction,
            WorkStore store,
            ToDos toDos,
            LessonService lessons) {
        this.scope = scope;
        this.transaction = transaction;
        this.store = store;
        this.toDos = toDos;
        this.lessons = lessons;
    }

    // The results of a test come first, see CapacityAssessmentService.
    @EventListener
    @Order(100)
    @Transactional(propagation = Propagation.MANDATORY)
    void on(TestsStored stored) {
        look(
                stored.tests().stream()
                        .filter(test -> test.kind() != EvidenceKind.FLIGHT_SUMMARY)
                        .map(TestsStored.One::partId)
                        .distinct()
                        .toList());
        lessons.look();
    }

    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    void on(TestsTakenBack back) {
        store.release();
        look(back.parts().stream().distinct().toList());
        lessons.look();
    }

    @EventListener
    @Order(100)
    @Transactional(propagation = Propagation.MANDATORY)
    void on(ProtocolSwitchedOn many) {
        everything();
    }

    @EventListener
    @Order(100)
    @Transactional(propagation = Propagation.MANDATORY)
    void on(RatedCapacityChanged many) {
        everything();
    }

    /** A battery that flies for the first time needs a test, and one that is out of its drone may need none. */
    @EventListener
    @Transactional(propagation = Propagation.MANDATORY)
    void on(PlacesChanged moved) {
        look(List.copyOf(moved.parts()));
    }

    private ToDos.Changes everything() {
        store.release();
        return new ToDos.Changes(lessons.look(), 0).and(look(store.all()));
    }

    private ToDos.Changes look(List<UUID> parts) {
        ToDos.Changes changes = new ToDos.Changes(0, 0);
        for (List<UUID> some : Portions.of(parts, AT_ONCE)) changes = changes.and(toDos.look(some));
        return changes;
    }

    /** Goes through every organisation. Trouble with one of them never stops the others. */
    public void run() {
        List<UUID> organisations = transaction.execute(status -> store.organisations());
        for (UUID organisation : organisations)
            try {
                scope.asOrganisation(
                        organisation,
                        () ->
                                transaction.executeWithoutResult(status -> {
                                    if (!store.first(organisation)) return;
                                    ToDos.Changes changes = everything();
                                    if (changes.added() + changes.closed() > 0)
                                        LOG.info(
                                                "To-dos of {}: {} new, {} done",
                                                organisation,
                                                changes.added(),
                                                changes.closed());
                                }));
            } catch (RuntimeException problem) {
                LOG.error("The to-dos of {} could not be looked at", organisation, problem);
            }
    }

    /** The clock. Tests switch it off and call `run` themselves. */
    @Service
    @ConditionalOnProperty(name = "aeris.work-rounds", havingValue = "true", matchIfMissing = true)
    static class Bell {
        private final WorkRounds rounds;

        Bell(WorkRounds rounds) {
            this.rounds = rounds;
        }

        // Soon after the start, so a new demo has its work queue at once.
        @Scheduled(initialDelayString = "PT3S", fixedDelayString = "PT1H")
        void ring() {
            rounds.run();
        }
    }
}
