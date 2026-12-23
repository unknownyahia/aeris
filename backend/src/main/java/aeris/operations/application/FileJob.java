package aeris.operations.application;

import aeris.evidence.api.FileKeeper;
import aeris.operations.internal.NightDatabase;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;

/**
 * Looks after the photos and reports. Files that belong to nothing go away after a week. Of all others it reads one
 * thirtieth and compares it with the fingerprint in the sealed history, so a changed or lost file is noticed within a
 * month.
 */
@Component
@Order(4)
class FileJob implements NightJob {
    private static final Logger LOG = LoggerFactory.getLogger(FileJob.class);
    private static final int AT_ONCE = 1_000;
    private final NightDatabase database;
    private final FileKeeper files;

    FileJob(NightDatabase database, FileKeeper files) {
        this.database = database;
        this.files = files;
    }

    private record Stored(UUID id, UUID key, String sha256) {}

    @Override
    public String name() {
        return "files";
    }

    @Override
    public String work(LocalDate night, LocalDate lastDone) {
        int removed = 0;
        for (Stored file :
                list("SELECT id, storage_key, NULL FROM files_to_remove('7 days', ?)", AT_ONCE))
            if (remove(file)) removed++;
        Integer[] slices = HistoryCheckJob.slices(night, lastDone);
        List<Stored> some =
                list(
                        "SELECT f.* FROM unnest(?::int[]) s, LATERAL files_slice(s, ?) f",
                        slices,
                        HistoryCheckJob.NIGHTS);
        int broken = 0;
        for (Stored file : some) if (!isWhole(file)) broken++;
        return "%d removed, %d checked, %d with a problem".formatted(removed, some.size(), broken);
    }

    private List<Stored> list(String question, Object... values) {
        return database.in(jdbc ->
                jdbc.sql(question)
                        .params(values)
                        .query((r, n) ->
                                new Stored(
                                        r.getObject(1, UUID.class),
                                        r.getObject(2, UUID.class),
                                        r.getString(3)))
                        .list());
    }

    /** The database first: it refuses when somebody has used the file in the meantime. The content goes before the commit. */
    private boolean remove(Stored file) {
        try {
            return database.in(jdbc -> {
                jdbc.sql("SELECT file_was_removed(?, 'It belonged to nothing for a week')")
                        .param(file.id())
                        .query((r, n) -> true)
                        .single();
                files.remove(file.key());
                return true;
            });
        } catch (DataAccessException inUse) {
            LOG.info("The file {} stays: {}", file.id(), inUse.getMessage());
            return false;
        }
    }

    private boolean isWhole(Stored file) {
        if (files.isWhole(file.key(), file.sha256())) return true;
        LOG.error(
                "The file {} is missing or was changed outside AERIS. See docs/protected-history.md",
                file.id());
        database.in(jdbc ->
                jdbc.sql("SELECT file_is_broken(?, 'a file is missing or was changed')")
                        .param(file.id())
                        .query((r, n) -> true)
                        .single());
        return false;
    }
}
