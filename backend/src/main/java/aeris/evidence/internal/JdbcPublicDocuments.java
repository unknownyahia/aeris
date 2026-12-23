package aeris.evidence.internal;

import aeris.evidence.api.PublicDocuments;
import aeris.shared.Refusal;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Asks the database for one public document. Which one is public is decided there (`public_document`) and not here. */
@Component
class JdbcPublicDocuments implements PublicDocuments {
    private final JdbcClient jdbc;
    private final FileStore store;

    JdbcPublicDocuments(JdbcClient jdbc, FileStore store) {
        this.jdbc = jdbc;
        this.store = store;
    }

    private record Row(UUID key, String sha256, String mediaType, String name) {}

    @Override
    @Transactional(readOnly = true)
    public Document open(String label, UUID file) {
        // A file that does not fit its fingerprint any more is no declaration of anybody.
        return jdbc.sql(
                        "SELECT storage_key, sha256, media_type, original_name FROM public_document(CAST(? AS bpchar), ?)")
                .params(label.length() == 26 ? label : "", file)
                .query((r, n) ->
                        new Row(
                                r.getObject(1, UUID.class),
                                r.getString(2),
                                r.getString(3),
                                r.getString(4)))
                .optional()
                .flatMap(row ->
                        store.find(row.key(), false)
                                .filter(path -> FileStore.fingerprint(path).equals(row.sha256()))
                                .map(path -> new Document(path, row.mediaType(), row.name())))
                .orElseThrow(() -> Refusal.notFound("This document"));
    }
}
