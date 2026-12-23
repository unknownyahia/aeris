package aeris.decisions.application;

import aeris.decisions.api.Colleague;
import aeris.decisions.api.WorkDesk;
import aeris.decisions.api.WorkKind;
import aeris.decisions.internal.WorkStore;
import aeris.decisions.internal.WorkStore.Item;
import aeris.identity.api.Access;
import aeris.identity.api.OpenWork;
import aeris.identity.api.Permission;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.util.EnumSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Whose to-do it is, and putting one aside. To-dos come and go by themselves, see ToDos. */
@Service
class WorkService implements WorkDesk, OpenWork {
    private final Access access;
    private final WorkStore store;
    private final ToDos toDos;

    WorkService(Access access, WorkStore store, ToDos toDos) {
        this.access = access;
        this.store = store;
        this.toDos = toDos;
    }

    @Override
    public Set<WorkKind> mine() {
        Set<WorkKind> kinds = EnumSet.noneOf(WorkKind.class);
        for (WorkKind kind : WorkKind.values()) if (access.has(kind.solves())) kinds.add(kind);
        return kinds;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public int count() {
        return access.current().organisation() == null ? 0 : store.count(mine());
    }

    @Override
    @Transactional(readOnly = true)
    public List<Colleague> colleagues(UUID id) {
        access.require(Permission.READ);
        return store.colleagues(find(id));
    }

    private Item find(UUID id) {
        return store.item(id).orElseThrow(() -> Refusal.notFound("This to-do"));
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public void change(UUID id, Optional<UUID> assignedTo, String dismissReason) {
        access.require(Permission.READ);
        Item item = find(id);
        if (!access.has(item.kind().solves()) && !item.aboutMe())
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING,
                    "Somebody else solves this one. Your role does not allow it.");
        if (!item.open())
            throw Refusal.of(
                    ErrorCode.VERSION_CHANGED, "This is done already. Load the page again.");
        if (assignedTo != null) {
            // Otherwise it would wait for somebody who cannot do anything about it.
            if (assignedTo.isPresent()
                    && store.colleagues(item).stream()
                            .noneMatch(c -> c.person().id().equals(assignedTo.get())))
                throw Refusal.of(
                        ErrorCode.NOT_FOUND,
                        "assignedTo",
                        "Nobody of this name in your organisation may solve this.");
            store.assign(id, assignedTo.orElse(null));
        }
        if (dismissReason == null) return;
        if (item.kind() == WorkKind.SAME_SLIP)
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST,
                    "dismissReason",
                    "This one is a question. Answer it, then it is done.");
        // It must be known what it is about, or it would come back within the hour.
        toDos.look(List.of(item.part()));
        if (!store.putAside(id, dismissReason.strip()))
            throw Refusal.of(
                    ErrorCode.VERSION_CHANGED, "This is done already. Load the page again.");
    }
}
