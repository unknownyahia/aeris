package aeris.parts.internal;

import aeris.identity.api.OrganisationShort;
import aeris.identity.api.PersonShort;
import aeris.parts.api.ElectronicsChange;
import aeris.parts.api.Identifier;
import aeris.parts.api.Identifier.Other;
import aeris.parts.api.NumberStatus;
import aeris.parts.api.PartNumbers;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Repository
class JdbcPartNumbers implements PartNumbers {
    private final JdbcClient jdbc;

    JdbcPartNumbers(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public List<Identifier> of(UUID part) {
        List<Identifier> all =
                jdbc.sql(
                                """
                                SELECT id, scheme, value, status, note, recorded_at, ended_at FROM part_identifier WHERE component_instance_id = ?
                                 ORDER BY ended_at IS NOT NULL, array_position(ARRAY['MAKER_SERIAL', 'ELECTRONICS_ID', 'GS1_DIGITAL_LINK', 'OTHER', 'OWN_CODE'], scheme::text), ended_at DESC, recorded_at DESC, id LIMIT 50
                                """)
                        .param(part)
                        .query((row, n) ->
                                new Identifier(
                                        row.getObject(1, UUID.class),
                                        row.getString(2),
                                        row.getString(3),
                                        NumberStatus.valueOf(row.getString(4)),
                                        row.getString(5),
                                        row.getTimestamp(6).toInstant(),
                                        row.getTimestamp(7) == null
                                                ? null
                                                : row.getTimestamp(7).toInstant(),
                                        null,
                                        null))
                        .list();
        boolean twice =
                jdbc.sql("SELECT number_is_used_twice(?)")
                        .param(part)
                        .query(Boolean.class)
                        .single();
        return twice
                ? all.stream().map(n -> n.status().counts() ? withOthers(part, n) : n).toList()
                : all;
    }

    /** A number that two parts carry never opens the wrong one: the reader sees both. */
    private Identifier withOthers(UUID part, Identifier number) {
        UUID type =
                jdbc.sql("SELECT component_type_id FROM component_instance WHERE id = ?")
                        .param(part)
                        .query(UUID.class)
                        .single();
        List<Match> same =
                matches(type, number.value()).stream()
                        .filter(Match::same)
                        .filter(m -> !part.equals(m.part()))
                        .filter(m -> m.part() == null || m.status().counts())
                        .toList();
        if (same.isEmpty()) return number;
        return number.with(
                same.stream()
                        .filter(m -> m.part() != null)
                        .map(m -> new Other(m.part(), m.code()))
                        .distinct()
                        .toList(),
                same.stream().anyMatch(m -> m.part() == null));
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public List<Match> matches(UUID type, String value) {
        return jdbc.sql(
                        """
                        SELECT m.component_instance_id, p.public_code, m.scheme, m.value, m.status, m.same
                          FROM parts_with_number(?, ?) m LEFT JOIN component_instance p ON p.id = m.component_instance_id
                         ORDER BY m.same DESC, m.status, p.public_code LIMIT 20
                        """)
                .params(type, value)
                .query((row, n) ->
                        new Match(
                                row.getObject(1, UUID.class),
                                row.getString(2),
                                row.getString(3),
                                row.getString(4),
                                row.getString(5) == null
                                        ? null
                                        : NumberStatus.valueOf(row.getString(5)),
                                row.getBoolean(6)))
                .list();
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public List<ElectronicsChange> electronics(UUID part) {
        return jdbc.sql(
                        """
                        SELECT c.id, c.changed_at, c.cycles_before, c.cycles_are_exact, c.note, c.organisation_id, organisation_name(c.organisation_id), w.id, w.display_name, c.recorded_at
                          FROM electronics_change c LEFT JOIN person w ON w.id = c.recorded_by WHERE c.component_instance_id = ? ORDER BY c.changed_at DESC
                        """)
                .param(part)
                .query((row, n) ->
                        new ElectronicsChange(
                                row.getObject(1, UUID.class),
                                row.getTimestamp(2).toInstant(),
                                row.getInt(3),
                                row.getBoolean(4),
                                row.getString(5),
                                new OrganisationShort(
                                        row.getObject(6, UUID.class), row.getString(7)),
                                row.getObject(8) == null
                                        ? null
                                        : new PersonShort(
                                                row.getObject(8, UUID.class), row.getString(9)),
                                row.getTimestamp(10).toInstant()))
                .list();
    }
}
