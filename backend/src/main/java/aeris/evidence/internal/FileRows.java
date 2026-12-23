package aeris.evidence.internal;

import aeris.evidence.api.StoredFile;
import aeris.evidence.api.StoredFile.State;
import aeris.shared.UuidV7;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** What the database knows about files. The row rules decide which ones exist for this person. */
@Repository
public class FileRows {
    /** `key` is its name in the store, and `uploader` the person who brought it. */
    public record Row(StoredFile file, UUID key, UUID uploader) {}

    private static final String FILE =
            "SELECT f.id, f.original_name, f.media_type, f.size_bytes, f.sha256, f.scan_status, f.uploaded_at, f.storage_key, f.uploaded_by FROM stored_file f ";

    private final JdbcClient jdbc;

    FileRows(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Files that are still there, and those that the virus check stopped. */
    public Optional<Row> find(UUID id) {
        return jdbc.sql(
                        FILE
                                + "WHERE f.id = ? AND (f.removed_at IS NULL OR f.scan_status = 'BLOCKED')")
                .param(id)
                .query(FileRows::row)
                .optional();
    }

    /** The same content in the own organisation, as far as this person may see it. */
    public Optional<Row> same(String sha256) {
        return jdbc.sql(
                        FILE
                                + "WHERE f.organisation_id = app_organisation() AND f.sha256 = ? AND f.removed_at IS NULL ORDER BY f.uploaded_at LIMIT 1")
                .param(sha256)
                .query(FileRows::row)
                .optional();
    }

    public int broughtInTheLastHour() {
        return jdbc.sql(
                        "SELECT count(*) FROM stored_file WHERE uploaded_by = app_person() AND uploaded_at > now() - interval '1 hour'")
                .query(Integer.class)
                .single();
    }

    /** A blocked file is written down without its content. */
    public Row add(String name, String mediaType, int size, String sha256, State state, UUID key) {
        UUID id = UuidV7.generate();
        jdbc.sql(
                        """
                        INSERT INTO stored_file (id, organisation_id, sha256, size_bytes, media_type, original_name, storage_key, uploaded_by, scan_status, keep_until, removed_at, removed_reason)
                        SELECT ?, app_organisation(), ?, ?, ?, ?, ?, app_person(), s, current_date + interval '10 years', CASE s WHEN 'BLOCKED' THEN clock_timestamp() END,
                               CASE s WHEN 'BLOCKED' THEN 'The virus check stopped it' END FROM (VALUES (?)) AS v (s)
                        """)
                .params(id, sha256, size, mediaType, name, key, state.name())
                .update();
        return find(id).orElseThrow();
    }

    static StoredFile file(ResultSet row) throws SQLException {
        return new StoredFile(
                row.getObject("id", UUID.class),
                row.getString("original_name"),
                row.getString("media_type"),
                row.getLong("size_bytes"),
                row.getString("sha256"),
                State.valueOf(row.getString("scan_status")),
                row.getTimestamp("uploaded_at").toInstant());
    }

    private static Row row(ResultSet row, int n) throws SQLException {
        return new Row(
                file(row),
                row.getObject("storage_key", UUID.class),
                row.getObject("uploaded_by", UUID.class));
    }
}
