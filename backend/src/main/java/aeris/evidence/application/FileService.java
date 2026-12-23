package aeris.evidence.application;

import aeris.evidence.api.StoredFile;
import aeris.evidence.api.StoredFile.State;
import aeris.evidence.domain.FileName;
import aeris.evidence.domain.FileType;
import aeris.evidence.internal.FileRows;
import aeris.evidence.internal.FileRows.Row;
import aeris.evidence.internal.FileStore;
import aeris.evidence.internal.Photos;
import aeris.evidence.internal.VirusScanner;
import aeris.identity.api.Access;
import aeris.identity.api.Permission;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.nio.file.Path;
import java.time.Duration;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/** Photos, reports and tables: taken in, checked, and given out only to people who may see what they belong to. */
@Service
public class FileService {
    /** 25 MB, as everywhere in AERIS. */
    public static final int LARGEST = 25 * 1024 * 1024;

    private static final Logger LOG = LoggerFactory.getLogger(FileService.class);
    private static final int IN_ONE_HOUR = 200;

    /** Somebody is waiting for the answer. What takes longer is checked a minute later. */
    private static final Duration PATIENCE = Duration.ofSeconds(20);

    /** A file that may be opened, and how the browser has to read it. */
    public record Opened(StoredFile file, Path path, String mediaType) {}

    private final Access access;
    private final FileRows rows;
    private final FileStore store;
    private final Photos photos;
    private final VirusScanner scanner;
    private final TransactionTemplate transaction;

    FileService(
            Access access,
            FileRows rows,
            FileStore store,
            Photos photos,
            VirusScanner scanner,
            PlatformTransactionManager transactions) {
        this.access = access;
        this.rows = rows;
        this.store = store;
        this.photos = photos;
        this.scanner = scanner;
        this.transaction = new TransactionTemplate(transactions);
    }

    /**
     * Takes a file in. The slow steps, looking for viruses and painting a photo, come before the transaction, so nobody
     * else has to wait for the database because of them.
     */
    public StoredFile add(String name, byte[] content) {
        access.require(Permission.EVIDENCE_ADD);
        if (content.length > LARGEST)
            throw Refusal.of(ErrorCode.FILE_TOO_LARGE, "file", "Files can have 25 MB at most.");
        if (transaction.execute(status -> rows.broughtInTheLastHour()) >= IN_ONE_HOUR)
            throw Refusal.of(
                    ErrorCode.TOO_MANY_REQUESTS,
                    "You have uploaded " + IN_ONE_HOUR + " files within an hour. Go on later.");
        FileType type =
                FileType.of(content)
                        .orElseThrow(() ->
                                Refusal.of(
                                        ErrorCode.FILE_TYPE_NOT_ALLOWED,
                                        "file",
                                        "AERIS takes photos (JPEG, PNG, WebP), PDF, and tables (CSV, JSON). This file is something else inside, whatever its name says."));
        State state = scanner.check(content, PATIENCE);
        if (state == State.BLOCKED) return blocked(name, type, content);
        byte[] small = null;
        if (type.isPhoto()) {
            Photos.Photo photo = photos.clean(type, content);
            type = photo.type();
            content = photo.content();
            small = photo.small();
        }
        return keep(FileName.of(name, type), type, content, small, state);
    }

    private StoredFile keep(String name, FileType type, byte[] content, byte[] small, State state) {
        String fingerprint = FileStore.fingerprint(content);
        return transaction.execute(status ->
                rows.same(fingerprint)
                        .map(Row::file)
                        .orElseGet(() -> {
                            UUID key = UUID.randomUUID();
                            store.write(key, content, small);
                            try {
                                return rows.add(
                                                name,
                                                type.mediaType(),
                                                content.length,
                                                fingerprint,
                                                state,
                                                key)
                                        .file();
                            } catch (RuntimeException refused) {
                                store.remove(key);
                                throw refused;
                            }
                        }));
    }

    /** Only the note stays that somebody brought it. Its content never reaches the store. */
    private StoredFile blocked(String name, FileType type, byte[] content) {
        return transaction
                .execute(status ->
                        rows.add(
                                FileName.of(name, type),
                                type.mediaType(),
                                content.length,
                                FileStore.fingerprint(content),
                                State.BLOCKED,
                                UUID.randomUUID()))
                .file();
    }

    @Transactional(readOnly = true)
    public StoredFile get(UUID id) {
        access.require(Permission.READ);
        return find(id).file();
    }

    private Row find(UUID id) {
        return rows.find(id).orElseThrow(() -> Refusal.notFound("This file"));
    }

    @Transactional(readOnly = true)
    public Opened open(UUID id, boolean small) {
        access.require(Permission.READ);
        Row row = find(id);
        StoredFile file = row.file();
        if (file.state() == State.BLOCKED)
            throw Refusal.of(
                    ErrorCode.FILE_BLOCKED,
                    "The virus check stopped this file, and nothing of it was kept.");
        if (file.state() == State.WAITING && !row.uploader().equals(access.person()))
            throw Refusal.of(
                    ErrorCode.FILE_NOT_CHECKED_YET,
                    "The virus check has not looked at this file yet. Until then, only the person who uploaded it can open it.");
        if (small && !file.mediaType().startsWith("image/"))
            throw Refusal.of(ErrorCode.BAD_REQUEST, "size", "Only photos have a small version.");
        Path path = store.find(row.key(), small).orElse(null);
        // The fingerprint stands in the sealed history. A file that does not fit it any more is no
        // proof of anything.
        if (path == null || (!small && !FileStore.fingerprint(path).equals(file.sha256()))) {
            LOG.error(
                    "The file {} is missing or was changed outside AERIS. See docs/protected-history.md",
                    id);
            throw Refusal.of(
                    ErrorCode.FILE_CHANGED,
                    "This file is missing, or somebody changed it outside AERIS. Tell whoever runs AERIS.");
        }
        return new Opened(file, path, small ? "image/jpeg" : file.mediaType());
    }
}
