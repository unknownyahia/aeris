package aeris.evidence.internal;

import aeris.evidence.api.ModelDocument;
import aeris.evidence.api.ModelDocument.Kind;
import aeris.identity.api.PersonShort;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Which files stand next to which model. The row rules hide what this organisation may not open. */
@Repository
public class ModelDocuments {
    private final JdbcClient jdbc;

    ModelDocuments(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Nothing when there is no such model for this organisation. */
    public Optional<Boolean> isOurs(UUID model) {
        return jdbc.sql(
                        "SELECT coalesce(organisation_id = app_organisation(), false) FROM component_type WHERE id = ?")
                .param(model)
                .query(Boolean.class)
                .optional();
    }

    public List<ModelDocument> of(UUID model) {
        return jdbc.sql(
                        """
                        SELECT f.id, f.original_name, f.media_type, f.size_bytes, f.sha256, f.scan_status, f.uploaded_at, d.kind, d.access_level, d.added_at, p.id AS person_id, p.display_name
                          FROM model_document d JOIN stored_file f ON f.id = d.file_id LEFT JOIN person p ON p.id = d.added_by
                         WHERE d.component_type_id = ? AND d.removed_at IS NULL ORDER BY d.added_at, f.id
                        """)
                .param(model)
                .query((row, n) ->
                        new ModelDocument(
                                FileRows.file(row),
                                Kind.valueOf(row.getString("kind")),
                                ModelDocument.Access.valueOf(row.getString("access_level")),
                                row.getTimestamp("added_at").toInstant(),
                                row.getString("display_name") == null
                                        ? null
                                        : new PersonShort(
                                                row.getObject("person_id", UUID.class),
                                                row.getString("display_name"))))
                .list();
    }

    public boolean isUsable(UUID file) {
        return jdbc.sql(
                        "SELECT EXISTS (SELECT 1 FROM stored_file WHERE id = ? AND organisation_id = app_organisation() AND removed_at IS NULL)")
                .param(file)
                .query(Boolean.class)
                .single();
    }

    /** Returns false when it is there already. One that was taken away can come back, also as another kind. */
    public boolean add(UUID model, UUID file, Kind kind) {
        return jdbc.sql(
                                """
                                INSERT INTO model_document (component_type_id, file_id, kind, access_level, added_by) VALUES (?, ?, ?, ?, app_person())
                                ON CONFLICT (component_type_id, file_id) DO UPDATE SET kind = excluded.kind, access_level = excluded.access_level, added_by = excluded.added_by,
                                       added_at = clock_timestamp(), removed_at = NULL, removed_by = NULL WHERE model_document.removed_at IS NOT NULL
                                """)
                        .params(model, file, kind.name(), kind.access().name())
                        .update()
                == 1;
    }

    public boolean remove(UUID model, UUID file) {
        return jdbc.sql(
                                "UPDATE model_document SET removed_at = clock_timestamp(), removed_by = app_person() WHERE component_type_id = ? AND file_id = ? AND removed_at IS NULL")
                        .params(model, file)
                        .update()
                == 1;
    }
}
