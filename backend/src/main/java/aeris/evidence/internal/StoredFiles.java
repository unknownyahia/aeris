package aeris.evidence.internal;

import aeris.evidence.api.FileKeeper;
import aeris.evidence.api.StoredFile.State;
import aeris.evidence.domain.FileType;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Files as the jobs of the night see them. */
@Component
class StoredFiles implements FileKeeper {
    /** Nobody is waiting in front of a screen, so the scanner may take its time. */
    private static final Duration PATIENCE = Duration.ofMinutes(3);

    private final FileStore store;
    private final Photos photos;
    private final VirusScanner scanner;

    StoredFiles(FileStore store, Photos photos, VirusScanner scanner) {
        this.store = store;
        this.photos = photos;
        this.scanner = scanner;
    }

    @Override
    public void put(UUID key, byte[] content) {
        FileType type = FileType.of(content).orElseThrow();
        store.write(key, content, type.isPhoto() ? photos.clean(type, content).small() : null);
    }

    @Override
    public State check(UUID key) {
        Optional<Path> file = store.find(key, false);
        if (file.isEmpty()) return State.WAITING;
        try (InputStream content = Files.newInputStream(file.get())) {
            return scanner.check(content, PATIENCE);
        } catch (IOException gone) {
            return State.WAITING;
        }
    }

    @Override
    public void remove(UUID key) {
        store.remove(key);
    }

    @Override
    public boolean isWhole(UUID key, String sha256) {
        return store.find(key, false)
                .map(FileStore::fingerprint)
                .filter(sha256::equals)
                .isPresent();
    }

    @Override
    public boolean hasScanner() {
        return scanner.exists();
    }

    @Override
    public Optional<Instant> scannerKnowledge() {
        return scanner.knowledge();
    }
}
