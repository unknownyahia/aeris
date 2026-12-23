package aeris.evidence.api;

import java.time.Instant;
import java.util.UUID;

/** A photo or a report. `state` says whether the virus check has looked at it. */
public record StoredFile(
        UUID id,
        String name,
        String mediaType,
        long sizeBytes,
        String sha256,
        State state,
        Instant uploadedAt) {
    public enum State {
        WAITING,
        CLEAN,
        BLOCKED
    }
}
