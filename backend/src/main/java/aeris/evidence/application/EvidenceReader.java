package aeris.evidence.application;

import aeris.evidence.api.Evidence;
import aeris.evidence.api.EvidenceKind;
import aeris.evidence.internal.EvidenceStore;
import aeris.identity.api.Access;
import aeris.identity.api.Permission;
import aeris.parts.api.Parts;
import aeris.shared.Page;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Reads tests. */
@Service
public class EvidenceReader {
    private final Access access;
    private final Parts parts;
    private final EvidenceStore store;

    EvidenceReader(Access access, Parts parts, EvidenceStore store) {
        this.access = access;
        this.parts = parts;
        this.store = store;
    }

    @Transactional(readOnly = true)
    public Page<Evidence> ofPart(UUID partId, Set<EvidenceKind> kinds, int limit, String cursor) {
        access.require(Permission.READ);
        parts.get(partId);
        List<String> after = Page.after(cursor, 2);
        return Page.of(
                store.ofPart(
                        partId,
                        kinds,
                        after == null ? null : Instant.parse(after.get(0)),
                        after == null ? null : UUID.fromString(after.get(1)),
                        limit + 1),
                limit,
                t -> List.of(t.observedAt(), t.id()));
    }

    @Transactional(readOnly = true)
    public Evidence get(UUID id) {
        access.require(Permission.READ);
        return store.get(id);
    }
}
