package aeris.evidence.api;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * What the jobs of the night, the watch and the demo may do with files. They know a file by its number in the store, and never
 * by its name or by whom it belongs to.
 */
public interface FileKeeper {
    /** Brings the content of a file that AERIS itself comes with. */
    void put(UUID key, byte[] content);

    /** Shows a stored file to the virus scanner once more. WAITING when no scanner answers. */
    StoredFile.State check(UUID key);

    /** Takes the content away for good. */
    void remove(UUID key);

    /** Is the content still there, and exactly what was stored? */
    boolean isWhole(UUID key, String sha256);

    /** Was a virus scanner set up at all? */
    boolean hasScanner();

    /** The day of what the scanner knows about viruses, or nothing when it does not answer. */
    Optional<Instant> scannerKnowledge();
}
