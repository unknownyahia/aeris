package aeris.identity.api;

import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Remembers who is asking while a request or a background job runs. Every transaction reads it once, at its start,
 * and tells the database. So the actor can only change between transactions, never inside one.
 */
@Component
public class ActorScope {
    private static final ThreadLocal<Actor> NOW = new ThreadLocal<>();
    private final JdbcClient jdbc;

    public ActorScope(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Nobody, as long as nothing was said. The database then answers with nothing. */
    public Actor current() {
        Actor actor = NOW.get();
        return actor == null ? Actor.NOBODY : actor;
    }

    public <T> T as(Actor actor, Supplier<T> work) {
        if (TransactionSynchronizationManager.isActualTransactionActive())
            throw new IllegalStateException("The actor cannot change inside a transaction");
        Actor before = NOW.get();
        NOW.set(actor);
        try {
            return work.get();
        } finally {
            if (before == null) NOW.remove();
            else NOW.set(before);
        }
    }

    /** Background work has no person. It runs for the organisation that owns the drone, and sees only that one. */
    public void asOwnerOf(UUID drone, Runnable work) {
        as(
                Actor.jobFor(ownerOf(drone).orElse(null)),
                () -> {
                    work.run();
                    return null;
                });
    }

    public <T> T asOwnerOf(UUID drone, Supplier<T> work) {
        return as(Actor.jobFor(ownerOf(drone).orElse(null)), work);
    }

    /** Background work that belongs to a person, for example to the one who flew. Nobody asks for a permission again. */
    public void asPerson(UUID person, UUID drone, Runnable work) {
        as(
                Actor.jobOf(person, ownerOf(drone).orElse(null)),
                () -> {
                    work.run();
                    return null;
                });
    }

    /** Background work for a whole organisation. */
    public void asOrganisation(UUID organisation, Runnable work) {
        as(
                Actor.jobFor(organisation),
                () -> {
                    work.run();
                    return null;
                });
    }

    private Optional<UUID> ownerOf(UUID drone) {
        return jdbc.sql("SELECT owner_of_drone(?)")
                .param(drone)
                .query((row, n) -> Optional.ofNullable(row.getObject(1, UUID.class)))
                .single();
    }
}
