package aeris.decisions.api;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** What a person can do with a to-do, besides solving it. */
public interface WorkDesk {
    /** The kinds that the person who is asking may solve. */
    Set<WorkKind> mine();

    /** Colleagues who may solve this one, in the order of their names. */
    List<Colleague> colleagues(UUID item);

    /**
     * Gives a to-do to somebody, or puts it aside with a reason. Then it does not come back for the same reason.
     *
     * @param assignedTo nothing: leave it as it is. Empty: nobody any more
     * @param dismissReason nothing: it stays open
     */
    void change(UUID item, Optional<UUID> assignedTo, String dismissReason);
}
