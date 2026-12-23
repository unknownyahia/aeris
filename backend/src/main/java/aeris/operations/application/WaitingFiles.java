package aeris.operations.application;

import aeris.evidence.api.FileKeeper;
import aeris.evidence.api.StoredFile.State;
import aeris.operations.internal.NightDatabase;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

/** Files that came while the virus scanner was away are shown to it as soon as it is back. */
@Service
public class WaitingFiles {
    private static final int AT_ONCE = 20;
    private final NightDatabase database;
    private final FileKeeper files;

    WaitingFiles(NightDatabase database, FileKeeper files) {
        this.database = database;
        this.files = files;
    }

    private record Waiting(UUID id, UUID key) {}

    /** The oldest first. One that the scanner cannot read stays, and does not hold up the others. */
    public void check() {
        if (files.scannerKnowledge().isEmpty()) return;
        List<Waiting> waiting =
                database.in(jdbc ->
                        jdbc.sql("SELECT id, storage_key FROM files_waiting(?)")
                                .param(AT_ONCE)
                                .query((r, n) ->
                                        new Waiting(
                                                r.getObject(1, UUID.class),
                                                r.getObject(2, UUID.class)))
                                .list());
        for (Waiting file : waiting) {
            State state = files.check(file.key());
            if (state == State.WAITING) continue;
            boolean clean = state == State.CLEAN;
            database.in(jdbc -> {
                jdbc.sql("SELECT file_was_checked(?, ?)")
                        .params(file.id(), clean)
                        .query((r, n) -> true)
                        .single();
                if (!clean) files.remove(file.key());
                return null;
            });
        }
    }

    /** Tests switch this off and call `check` themselves. */
    @Service
    @ConditionalOnProperty(
            name = "aeris.files.check-waiting",
            havingValue = "true",
            matchIfMissing = true)
    static class Rounds {
        private final WaitingFiles files;

        Rounds(WaitingFiles files) {
            this.files = files;
        }

        @Scheduled(initialDelayString = "PT1M", fixedDelayString = "PT1M")
        void round() {
            files.check();
        }
    }
}
