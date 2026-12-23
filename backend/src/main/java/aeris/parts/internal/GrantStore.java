package aeris.parts.internal;

import aeris.identity.api.OrganisationShort;
import aeris.identity.api.PersonShort;
import aeris.parts.api.AccessGrant;
import aeris.parts.api.AccessGrant.Direction;
import aeris.parts.api.AccessGrant.Thing;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** What is shared between organisations, and how a part changes hands. */
@Repository
public class GrantStore {
    /** Where the next page begins. */
    public record After(boolean open, Instant from, UUID id) {}

    private static final String GRANT =
            """
            SELECT g.*, g.grantor_organisation_id = app_organisation() AS given, g.revoked_at IS NULL AND g.valid_to > now() AS open,
                   organisation_name(CASE WHEN g.grantor_organisation_id = app_organisation() THEN g.grantee_organisation_id ELSE g.grantor_organisation_id END) AS partner_name,
                   d.public_code AS drone_code, p.public_code AS part_code, w.id AS person_id, w.display_name
              FROM access_grant g LEFT JOIN drone d ON d.id = g.drone_id LEFT JOIN component_instance p ON p.id = g.component_instance_id LEFT JOIN person w ON w.id = g.granted_by
            """;

    private final JdbcClient jdbc;

    GrantStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    private static AccessGrant read(ResultSet r, int n) throws SQLException {
        boolean given = r.getBoolean("given");
        return new AccessGrant(
                r.getObject("id", UUID.class),
                given ? Direction.GIVEN : Direction.RECEIVED,
                new OrganisationShort(
                        r.getObject(
                                given ? "grantee_organisation_id" : "grantor_organisation_id",
                                UUID.class),
                        r.getString("partner_name")),
                thing(r, "drone_id", "drone_code"),
                thing(r, "component_instance_id", "part_code"),
                r.getBoolean("can_add_evidence"),
                r.getBoolean("can_change_parts"),
                r.getString("purpose"),
                r.getTimestamp("valid_from").toInstant(),
                r.getTimestamp("valid_to").toInstant(),
                r.getTimestamp("revoked_at") == null
                        ? null
                        : r.getTimestamp("revoked_at").toInstant(),
                r.getObject("person_id") == null
                        ? null
                        : new PersonShort(
                                r.getObject("person_id", UUID.class), r.getString("display_name")));
    }

    private static Thing thing(ResultSet r, String id, String code) throws SQLException {
        UUID thing = r.getObject(id, UUID.class);
        if (thing == null) return null;
        // When a permission has ended, the guest does not see the thing any more, not even its
        // name.
        String name = r.getString(code);
        return new Thing(thing, name == null ? "" : name);
    }

    public List<AccessGrant> list(
            Direction direction, UUID part, UUID drone, After after, int limit) {
        return jdbc.sql(
                        "SELECT * FROM ("
                                + GRANT
                                + """
                                ) x WHERE (CAST(:given AS boolean) IS NULL OR x.given = :given)
                                   AND (CAST(:part AS uuid) IS NULL OR x.component_instance_id = :part) AND (CAST(:drone AS uuid) IS NULL OR x.drone_id = :drone)
                                   AND (CAST(:open AS boolean) IS NULL OR (x.open, x.valid_from, x.id) < (:open, CAST(:from AS timestamptz), CAST(:id AS uuid)))
                                 ORDER BY x.open DESC, x.valid_from DESC, x.id DESC LIMIT :limit
                                """)
                .param("given", direction == null ? null : direction == Direction.GIVEN)
                .param("part", part)
                .param("drone", drone)
                .param("open", after == null ? null : after.open())
                .param("from", after == null ? null : Timestamp.from(after.from()))
                .param("id", after == null ? null : after.id())
                .param("limit", limit)
                .query(GrantStore::read)
                .list();
    }

    public AccessGrant get(UUID id) {
        return jdbc.sql(GRANT + " WHERE g.id = ?").param(id).query(GrantStore::read).single();
    }

    /** The name of an organisation that can receive something, if it exists and is not the own one. */
    public Optional<String> partner(UUID organisation) {
        return jdbc.sql(
                        "SELECT organisation_name(?) WHERE ? <> app_organisation() AND organisation_name(?) IS NOT NULL")
                .params(organisation, organisation, organisation)
                .query(String.class)
                .optional();
    }

    /** Nothing: the own organisation does not see this drone. False: it sees it as a guest. */
    public Optional<Boolean> ownsDrone(UUID drone) {
        return jdbc.sql(
                        """
                        SELECT EXISTS (SELECT 1 FROM drone_custody c WHERE c.drone_id = d.id AND c.owner_organisation_id = app_organisation() AND c.valid_to IS NULL)
                          FROM drone d WHERE d.id = ? AND is_my_drone(d.id)
                        """)
                .param(drone)
                .query(Boolean.class)
                .optional();
    }

    /** A new permission takes the place of an open one for the same thing and the same partner. */
    public void endSame(UUID partner, UUID drone, UUID part, UUID person) {
        jdbc.sql(
                        """
                        UPDATE access_grant SET revoked_at = greatest(clock_timestamp(), valid_from), revoked_by = ? WHERE grantor_organisation_id = app_organisation() AND grantee_organisation_id = ?
                           AND drone_id IS NOT DISTINCT FROM ?::uuid AND component_instance_id IS NOT DISTINCT FROM ?::uuid AND revoked_at IS NULL AND valid_to > now()
                        """)
                .params(Arrays.asList(person, partner, drone, part))
                .update();
    }

    public void insert(
            UUID id,
            UUID partner,
            UUID drone,
            UUID part,
            boolean canAddEvidence,
            boolean canChangeParts,
            String purpose,
            Instant until,
            UUID organisation,
            UUID person) {
        jdbc.sql(
                        """
                        INSERT INTO access_grant (id, grantor_organisation_id, grantee_organisation_id, drone_id, component_instance_id, can_add_evidence, can_change_parts, purpose, valid_from, valid_to, granted_by)
                        VALUES (?, ?, ?, ?, ?, ?, ?, btrim(?), now(), ?, ?)
                        """)
                .params(
                        Arrays.asList(
                                id,
                                organisation,
                                partner,
                                drone,
                                part,
                                canAddEvidence,
                                canChangeParts,
                                purpose,
                                Timestamp.from(until),
                                person))
                .update();
    }

    /** Says whether the own organisation gave such a permission, also when it has ended already. */
    public boolean end(UUID id, UUID person) {
        jdbc.sql(
                        """
                        UPDATE access_grant SET revoked_at = greatest(clock_timestamp(), valid_from), revoked_by = ? WHERE id = ? AND grantor_organisation_id = app_organisation()
                           AND revoked_at IS NULL AND valid_to > now()
                        """)
                .params(person, id)
                .update();
        return jdbc.sql(
                        "SELECT EXISTS (SELECT 1 FROM access_grant WHERE id = ? AND grantor_organisation_id = app_organisation())")
                .param(id)
                .query(Boolean.class)
                .single();
    }

    public void transfer(UUID id, UUID part, UUID owner, UUID holder, String reason) {
        jdbc.sql("SELECT transfer_part(?, ?, ?, ?, clock_timestamp(), btrim(?))")
                .params(id, part, owner, holder, reason)
                .query((row, n) -> 0)
                .single();
    }
}
