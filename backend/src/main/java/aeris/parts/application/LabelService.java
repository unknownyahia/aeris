package aeris.parts.application;

import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.parts.api.Label;
import aeris.parts.api.PartLabel;
import aeris.parts.api.PartShort;
import aeris.parts.domain.LabelToken;
import aeris.parts.internal.LabelStore;
import aeris.parts.internal.PartStore;
import aeris.shared.Page;
import aeris.shared.Refusal;
import aeris.shared.SearchWords;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** What stands on a part and leads to its page. One label works at a time, so a lost one is no open door. */
@Service
public class LabelService {
    private record NewLabel(UUID part, String reason) {}

    private final Access access;
    private final Once once;
    private final PartDoor door;
    private final PartStore parts;
    private final LabelStore labels;

    LabelService(Access access, Once once, PartDoor door, PartStore parts, LabelStore labels) {
        this.access = access;
        this.once = once;
        this.door = door;
        this.parts = parts;
        this.labels = labels;
    }

    /** The label is lost, or nobody can read it. The old one opens nothing from this moment on. */
    @Transactional
    public Label replace(UUID part, String key, String reason) {
        access.require(Permission.ASSET_ADD);
        return once.answer(
                "replace label",
                key,
                new NewLabel(part, reason),
                Label.class,
                () -> {
                    door.inHand(part);
                    Instant now = parts.now();
                    labels.end(part, access.person(), reason, now);
                    labels.insert(LabelToken.generate(), part, access.person(), now);
                    return labels.of(part).getFirst();
                });
    }

    /** Which part is this? The answer is the same for a label that never was, one that ended, and one of somebody else. */
    @Transactional(readOnly = true)
    public PartShort open(String text) {
        access.require(Permission.READ);
        return labels.partOf(text).orElseThrow(() -> Refusal.notFound("This label"));
    }

    @Transactional(readOnly = true)
    public Page<PartLabel> all(String category, String search, int limit, String cursor) {
        access.require(Permission.READ);
        List<String> after = Page.after(cursor, 2);
        return Page.of(
                labels.all(
                        category,
                        SearchWords.of(search),
                        after == null ? null : Instant.parse(after.get(0)),
                        after == null ? null : UUID.fromString(after.get(1)),
                        limit + 1),
                limit,
                one -> List.of(one.registeredAt(), one.part().id()));
    }
}
