package aeris.evidence.api;

import java.util.List;
import java.util.UUID;

/**
 * Tests were stored: one from a form, or many from a file. Whoever listens works inside the same transaction, so all of it
 * is saved or nothing.
 */
public record TestsStored(List<One> tests) {
    public record One(UUID evidenceId, UUID partId, EvidenceKind kind) {}
}
