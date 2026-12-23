package aeris.decisions.application;

import aeris.decisions.domain.Needs;
import aeris.decisions.domain.Needs.Battery;
import aeris.decisions.domain.Needs.Need;
import aeris.decisions.internal.WorkStore;
import aeris.decisions.internal.WorkStore.Open;
import aeris.shared.Days;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Keeps the to-dos of the current organisation true. It never remembers what changed. It looks at a battery, says what it
 * needs, and compares that with what is written down. So it does not matter how often it runs, or whether something was
 * missed in between.
 */
@Service
public class ToDos {
    private final WorkStore store;
    private final Clock clock;

    ToDos(WorkStore store, Clock clock) {
        this.store = store;
        this.clock = clock;
    }

    /** How many to-dos came and went. */
    public record Changes(int added, int closed) {
        Changes and(Changes more) {
            return new Changes(added + more.added, closed + more.closed);
        }
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public Changes look(Collection<UUID> parts) {
        if (parts.isEmpty()) return new Changes(0, 0);
        LocalDate today = Days.of(clock.instant());
        List<Open> open = new ArrayList<>(store.open(parts));
        int added = 0;
        for (Battery battery : store.batteries(parts))
            for (Need need : Needs.of(battery, today)) {
                Open same = take(open, battery.part(), need);
                if (same == null) added += store.add(battery.part(), need) ? 1 : 0;
                else if (!need.about().equals(same.about())
                        || !Objects.equals(need.dueOn(), same.dueOn()))
                    store.update(same.id(), need);
            }
        open.forEach(item -> store.done(item.id()));
        return new Changes(added, open.size());
    }

    /** What is left in the list at the end has no reason any more. */
    private static Open take(List<Open> open, UUID part, Need need) {
        for (Open item : open)
            if (item.part().equals(part) && item.kind() == need.kind()) {
                open.remove(item);
                return item;
            }
        return null;
    }
}
