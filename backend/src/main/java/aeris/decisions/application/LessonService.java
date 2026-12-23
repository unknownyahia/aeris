package aeris.decisions.application;

import aeris.decisions.api.Lesson;
import aeris.decisions.domain.Slips;
import aeris.decisions.domain.Slips.Found;
import aeris.decisions.internal.LessonStore;
import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.time.Clock;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Never the same slip twice: AERIS counts corrections, and asks for the cause when one reason comes again and again. */
@Service
public class LessonService {
    private final Access access;
    private final Once once;
    private final LessonStore store;
    private final Clock clock;

    LessonService(Access access, Once once, LessonStore store, Clock clock) {
        this.access = access;
        this.once = once;
        this.store = store;
        this.clock = clock;
    }

    /** @return how many questions are new */
    @Transactional(propagation = Propagation.MANDATORY)
    public int look() {
        List<Slips.Slip> slips = store.slips(clock.instant());
        if (slips.isEmpty()) return 0;
        int opened = 0;
        for (Found found : Slips.of(slips, store.known())) opened += store.open(found) ? 1 : 0;
        return opened;
    }

    /** Whoever puts tests right sees all of them, everybody else only what is about the own tests. */
    private boolean maySee(Lesson lesson) {
        return access.has(Permission.EVIDENCE_CORRECT)
                || (lesson.person() != null
                        && lesson.person().id().equals(access.current().person()));
    }

    @Transactional(readOnly = true)
    public List<Lesson> all() {
        access.require(Permission.READ);
        return store.all().stream().filter(this::maySee).toList();
    }

    @Transactional(readOnly = true)
    public Lesson get(UUID id) {
        access.require(Permission.READ);
        return store.get(id).filter(this::maySee).orElseThrow(() -> Refusal.notFound("This page"));
    }

    @Transactional
    public Lesson answer(UUID id, String key, String cause, String change) {
        access.require(Permission.EVIDENCE_ADD);
        return once.answer(
                "answer lesson",
                key,
                List.of(id, cause, change),
                Lesson.class,
                () -> {
                    if (get(id).answeredAt() != null)
                        throw Refusal.of(
                                ErrorCode.VERSION_CHANGED,
                                "Somebody has answered this before. Load the page again and look at the answer.");
                    store.answer(id, cause.strip(), change.strip());
                    return get(id);
                });
    }
}
