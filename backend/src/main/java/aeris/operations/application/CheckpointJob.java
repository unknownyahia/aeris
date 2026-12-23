package aeris.operations.application;

import aeris.operations.internal.NightDatabase;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/**
 * Takes one fingerprint of all histories and writes it into a file outside the database, one line per night. With this
 * file, `aeris verify-history` can prove later that nobody has changed an old record.
 */
@Component
@Order(1)
public class CheckpointJob implements NightJob {
    public static final String FILE = "history-checkpoints.jsonl";
    private final NightDatabase database;
    private final Path folder;
    private final ObjectMapper json;

    CheckpointJob(
            NightDatabase database,
            @Value("${aeris.checkpoint.directory}") Path folder,
            ObjectMapper json) {
        this.database = database;
        this.folder = folder;
        this.json = json;
    }

    @Override
    public String name() {
        return "history-checkpoint";
    }

    private record Taken(long id, Map<String, Object> line) {}

    @Override
    public String work(LocalDate night, LocalDate lastDone) {
        // Saved first, because the checkpoint holds back every new record until its transaction
        // ends.
        Taken taken =
                database.in(jdbc ->
                        jdbc.sql(
                                        """
                                        SELECT id, to_char(taken_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS taken_at, chains, links, fingerprint
                                          FROM take_history_checkpoint()
                                        """)
                                .query((r, n) -> {
                                    Map<String, Object> line = new LinkedHashMap<>();
                                    line.put("checkpoint", r.getLong("id"));
                                    line.put("takenAt", r.getString("taken_at"));
                                    line.put("histories", r.getLong("chains"));
                                    line.put("records", r.getLong("links"));
                                    line.put("fingerprint", r.getString("fingerprint"));
                                    return new Taken(r.getLong("id"), line);
                                })
                                .single());
        write(json.writeValueAsString(taken.line()));
        database.in(jdbc ->
                jdbc.sql(
                                "UPDATE history_checkpoint SET stored_outside_at = clock_timestamp(), stored_outside_where = ? WHERE id = ?")
                        .params(FILE, taken.id())
                        .update());
        return taken.line().get("histories")
                + " histories with "
                + taken.line().get("records")
                + " records";
    }

    /** Adds one line and waits until it is really on the disk. */
    private void write(String line) {
        try {
            Files.createDirectories(folder);
            try (FileChannel file =
                    FileChannel.open(
                            folder.resolve(FILE),
                            StandardOpenOption.CREATE,
                            StandardOpenOption.APPEND)) {
                file.write(ByteBuffer.wrap((line + "\n").getBytes(StandardCharsets.UTF_8)));
                file.force(true);
            }
        } catch (IOException problem) {
            throw new UncheckedIOException(
                    "The checkpoint could not be written to " + folder, problem);
        }
    }
}
