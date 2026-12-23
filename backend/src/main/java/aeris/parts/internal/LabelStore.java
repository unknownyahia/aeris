package aeris.parts.internal;

import aeris.identity.api.PersonShort;
import aeris.parts.api.Label;
import aeris.parts.api.Labels;
import aeris.parts.api.PartLabel;
import aeris.parts.api.PartShort;
import aeris.parts.api.PartTypeShort;
import aeris.parts.domain.LabelToken;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Labels in the database. It allows one of a part that works, and lets one end only once. */
@Repository
public class LabelStore implements Labels {
    private final JdbcClient jdbc;
    private final String website;

    LabelStore(
            JdbcClient jdbc,
            @Value("${aeris.website-address:http://localhost:3206}") String website) {
        this.jdbc = jdbc;
        this.website = website.replaceAll("/$", "");
    }

    private String address(String token) {
        return website + "/p/" + token;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public List<Label> of(UUID part) {
        return jdbc.sql(
                        """
                        SELECT l.token, l.created_at, l.voided_at, w.id, w.display_name, l.void_reason FROM part_label l LEFT JOIN person w ON w.id = l.voided_by
                         WHERE l.component_instance_id = ? ORDER BY l.voided_at DESC NULLS FIRST, l.created_at DESC LIMIT 20
                        """)
                .param(part)
                .query((r, n) ->
                        new Label(
                                r.getString(1),
                                address(r.getString(1)),
                                r.getTimestamp(2).toInstant(),
                                r.getTimestamp(3) == null ? null : r.getTimestamp(3).toInstant(),
                                r.getObject(4) == null
                                        ? null
                                        : new PersonShort(
                                                r.getObject(4, UUID.class), r.getString(5)),
                                r.getString(6)))
                .list();
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<UUID> find(String text) {
        return partOf(text).map(PartShort::id);
    }

    public void insert(String token, UUID part, UUID person, Instant at) {
        jdbc.sql(
                        "INSERT INTO part_label (token, component_instance_id, created_by, created_at) VALUES (?, ?, ?, ?)")
                .params(token, part, person, Timestamp.from(at))
                .update();
    }

    /** From this moment on, the label that worked so far opens nothing. */
    public void end(UUID part, UUID person, String reason, Instant at) {
        jdbc.sql(
                        "UPDATE part_label SET voided_at = ?, voided_by = ?, void_reason = ? WHERE component_instance_id = ? AND voided_at IS NULL")
                .params(Timestamp.from(at), person, reason, part)
                .update();
    }

    private static final String SHORT =
            "SELECT p.id, p.public_code, p.serial_number, t.name, t.category, t.id AS type_id, t.type_code, t.manufacturer, l.token, p.created_at"
                    + " FROM part_label l JOIN component_instance p ON p.id = l.component_instance_id JOIN component_type t ON t.id = p.component_type_id"
                    + " WHERE l.voided_at IS NULL";

    private static PartShort part(ResultSet r) throws SQLException {
        return new PartShort(
                r.getObject("id", UUID.class),
                r.getString("public_code"),
                r.getString("serial_number"),
                r.getString("name"),
                r.getString("category"));
    }

    /** The part behind a label that works, found by its whole code or by how it begins. */
    public Optional<PartShort> partOf(String text) {
        return LabelToken.read(text)
                .flatMap(code ->
                        jdbc.sql(
                                        SHORT
                                                + " AND l.token BETWEEN CAST(? AS bpchar) AND CAST(? AS bpchar)")
                                .params(code, code + "ZZZZZZZZZZ")
                                .query((r, n) -> part(r))
                                .optional());
    }

    /** Labels that work, the part that was registered last first. `before` and `beforeId` continue after the last one. */
    public List<PartLabel> all(
            String category, String words, Instant before, UUID beforeId, int limit) {
        return jdbc.sql(
                        SHORT
                                + """
                                 AND p.id IN (SELECT my_own_parts()) AND p.status <> 'RETIRED' AND (CAST(:category AS text) IS NULL OR t.category = :category)
                                 AND (CAST(:words AS text) IS NULL OR plain_number(:words) <> '' AND (strpos(plain_number(p.public_code), plain_number(:words)) > 0
                                      OR EXISTS (SELECT 1 FROM part_identifier n WHERE n.component_instance_id = p.id AND n.status <> 'WRONG' AND strpos(plain_number(n.value), plain_number(:words)) > 0)))
                                 AND (CAST(:before AS timestamptz) IS NULL OR (p.created_at, p.id) < (:before, CAST(:id AS uuid)))
                                 ORDER BY p.created_at DESC, p.id DESC LIMIT :limit
                                """)
                .param("category", category)
                .param("words", words)
                .param("before", before == null ? null : Timestamp.from(before))
                .param("id", beforeId)
                .param("limit", limit)
                .query((r, n) ->
                        new PartLabel(
                                part(r),
                                new PartTypeShort(
                                        r.getObject("type_id", UUID.class),
                                        r.getString("type_code"),
                                        r.getString("name"),
                                        r.getString("category"),
                                        r.getString("manufacturer")),
                                r.getString("token"),
                                address(r.getString("token")),
                                r.getTimestamp("created_at").toInstant()))
                .list();
    }
}
