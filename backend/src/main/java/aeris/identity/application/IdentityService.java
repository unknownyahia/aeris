package aeris.identity.application;

import aeris.identity.api.Access;
import aeris.identity.api.Actor;
import aeris.identity.api.Once;
import aeris.identity.api.OpenWork;
import aeris.identity.api.OrganisationShort;
import aeris.identity.api.Permission;
import aeris.identity.api.PersonShort;
import aeris.identity.api.Role;
import aeris.shared.ErrorCode;
import aeris.shared.Page;
import aeris.shared.Refusal;
import aeris.shared.UuidV7;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** People, organisations, invitations and fleets. The database enforces the same rules once more (V2, V8). */
@Service
public class IdentityService {
    private static final SecureRandom RANDOM = new SecureRandom();

    public enum Kind {
        OPERATOR,
        REPAIR_SHOP,
        MANUFACTURER,
        RECYCLER,
        AUTHORITY
    }

    public record Organisation(
            UUID id, String name, Kind kind, String country, String status, boolean demo) {}

    public record Belongs(OrganisationShort organisation, Role role) {}

    public record Me(
            UUID id,
            String name,
            String email,
            Organisation organisation,
            Role role,
            Set<Permission> permissions,
            List<UUID> fleets,
            List<Belongs> memberships,
            int openWork) {}

    public record Member(
            UUID id,
            PersonShort person,
            String email,
            Role role,
            List<UUID> fleets,
            Instant since) {}

    /** `link` is there only in the answer that creates the invitation. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Invitation(UUID id, String email, Role role, Instant expiresAt, String link) {}

    public record Fleet(UUID id, String code, String name, int drones) {}

    private final JdbcClient jdbc;
    private final Access access;
    private final Once once;
    // Who counts the to-dos needs to know who is asking, so both exist before they talk to each
    // other.
    private final ObjectProvider<OpenWork> work;
    private final String website;

    public IdentityService(
            JdbcClient jdbc,
            Access access,
            Once once,
            ObjectProvider<OpenWork> work,
            @Value("${aeris.website-address:http://localhost:3206}") String website) {
        this.jdbc = jdbc;
        this.access = access;
        this.once = once;
        this.work = work;
        this.website = website;
    }

    @Transactional(readOnly = true)
    public Me me() {
        Actor actor = access.current();
        record Person(String name, String email) {}
        Person person =
                jdbc.sql("SELECT display_name, email FROM person WHERE id = ?")
                        .param(access.person())
                        .query((row, n) -> new Person(row.getString(1), row.getString(2)))
                        .single();
        return new Me(
                actor.person(),
                person.name(),
                person.email(),
                actor.organisation() == null ? null : organisation(actor.organisation()),
                actor.role(),
                access.permissions(),
                jdbc.sql("SELECT my_fleet_limit() ORDER BY 1").query(UUID.class).list(),
                actor.memberships().stream()
                        .map(m ->
                                new Belongs(
                                        new OrganisationShort(m.organisation(), m.name()),
                                        m.role()))
                        .toList(),
                work.getObject().count());
    }

    /** Anybody who is signed in may create an organisation, and becomes its first owner. */
    @Transactional
    public Organisation create(String key, String name, Kind kind, String country) {
        return once.answerOutside(
                "create organisation",
                key,
                List.of(name, kind, country),
                Organisation.class,
                () -> {
                    UUID id = UuidV7.generate();
                    jdbc.sql("SELECT create_organisation(?, ?, ?, ?)")
                            .params(id, name.strip(), kind.name(), country)
                            .query()
                            .singleValue();
                    return organisation(id);
                });
    }

    @Transactional
    public OrganisationShort accept(String secret) {
        access.person();
        UUID id;
        try {
            id =
                    jdbc.sql("SELECT accept_invitation(?)")
                            .param(sha256(secret.strip()))
                            .query(UUID.class)
                            .single();
        } catch (DataAccessException refused) {
            // The same answer for a wrong, a used and an old invitation, so nobody can try out
            // secrets.
            throw Refusal.of(
                    ErrorCode.INVITATION_NOT_VALID,
                    "This invitation does not work any more. Ask for a new one.");
        }
        return jdbc.sql("SELECT id, name FROM organisation WHERE id = ?")
                .param(id)
                .query((row, n) ->
                        new OrganisationShort(row.getObject(1, UUID.class), row.getString(2)))
                .single();
    }

    @Transactional
    public Organisation rename(String name) {
        access.require(Permission.PEOPLE);
        jdbc.sql("UPDATE organisation SET name = ? WHERE id = ?")
                .params(name.strip(), access.organisation())
                .update();
        return organisation(access.organisation());
    }

    private Organisation organisation(UUID id) {
        return jdbc.sql(
                        "SELECT id, name, kind, country_code, status, demo FROM organisation WHERE id = ?")
                .param(id)
                .query((row, n) ->
                        new Organisation(
                                row.getObject(1, UUID.class),
                                row.getString(2),
                                Kind.valueOf(row.getString(3)),
                                row.getString(4),
                                row.getString(5),
                                row.getBoolean(6)))
                .optional()
                .orElseThrow(() -> Refusal.notFound("This organisation"));
    }

    private static final String MEMBER =
            """
            SELECT m.id, m.person_id, p.display_name, p.email, m.role, m.granted_at,
                   ARRAY(SELECT f.fleet_id FROM membership_fleet f WHERE f.membership_id = m.id ORDER BY f.fleet_id) AS fleets
              FROM membership m JOIN person p ON p.id = m.person_id
             WHERE m.organisation_id = ? AND m.ended_at IS NULL
            """;

    private static Member member(java.sql.ResultSet row, int n) throws java.sql.SQLException {
        return new Member(
                row.getObject("id", UUID.class),
                new PersonShort(
                        row.getObject("person_id", UUID.class), row.getString("display_name")),
                row.getString("email"),
                Role.valueOf(row.getString("role")),
                Arrays.asList((UUID[]) row.getArray("fleets").getArray()),
                row.getTimestamp("granted_at").toInstant());
    }

    @Transactional(readOnly = true)
    public Page<Member> members(int limit, String cursor) {
        access.require(Permission.READ);
        List<String> after = Page.after(cursor, 2);
        var query =
                jdbc.sql(
                                MEMBER
                                        + (after == null
                                                ? ""
                                                : " AND (lower(p.display_name), m.id) > (?, ?::uuid)")
                                        + " ORDER BY lower(p.display_name), m.id LIMIT ?")
                        .param(access.organisation());
        if (after != null) query = query.param(after.get(0)).param(after.get(1));
        List<Member> rows = query.param(limit + 1).query(IdentityService::member).list();
        return Page.of(
                rows,
                limit,
                m -> List.of(m.person().name().toLowerCase(java.util.Locale.ROOT), m.id()));
    }

    private Member member(UUID id) {
        return jdbc.sql(MEMBER + " AND m.id = ?")
                .params(access.organisation(), id)
                .query(IdentityService::member)
                .optional()
                .orElseThrow(() -> Refusal.notFound("This person"));
    }

    /** Empty means: leave as it is. A new role becomes a new row, so the member gets a new id. */
    @Transactional
    public Member change(UUID id, Role role, List<UUID> fleets) {
        access.require(Permission.PEOPLE);
        Member before = member(id);
        UUID now = id;
        if (role != null && role != before.role()) {
            if (before.role() == Role.OWNER) keepAnOwnerBesides(id);
            now = UuidV7.generate();
            jdbc.sql("SELECT change_role(?, ?, ?)")
                    .params(id, now, role.name())
                    .query()
                    .singleValue();
        }
        if (fleets != null && (now.equals(id) || !fleets.equals(before.fleets()))) {
            // Changing the own role can end the right to do this. Then the database says no, and
            // nothing is saved.
            jdbc.sql("DELETE FROM membership_fleet WHERE membership_id = ?").param(now).update();
            for (UUID fleet : List.copyOf(Set.copyOf(fleets))) {
                if (jdbc.sql("SELECT count(*) FROM fleet WHERE id = ? AND organisation_id = ?")
                                .params(fleet, access.organisation())
                                .query(Integer.class)
                                .single()
                        == 0)
                    throw Refusal.of(
                            ErrorCode.FLEET_OF_OTHER_ORGANISATION,
                            "fleets",
                            "One of these fleets does not belong to your organisation.");
                jdbc.sql("INSERT INTO membership_fleet (membership_id, fleet_id) VALUES (?, ?)")
                        .params(now, fleet)
                        .update();
            }
        }
        return member(now);
    }

    @Transactional
    public void end(UUID id) {
        access.require(Permission.PEOPLE);
        if (member(id).role() == Role.OWNER) keepAnOwnerBesides(id);
        jdbc.sql(
                        "UPDATE membership SET ended_at = clock_timestamp(), ended_by = ? WHERE id = ? AND ended_at IS NULL")
                .params(access.person(), id)
                .update();
    }

    /** The rows of all owners are locked, so two owners cannot remove each other at the same moment. */
    private void keepAnOwnerBesides(UUID id) {
        List<UUID> owners =
                jdbc.sql(
                                "SELECT id FROM membership WHERE organisation_id = ? AND role = 'OWNER' AND ended_at IS NULL ORDER BY id FOR UPDATE")
                        .param(access.organisation())
                        .query(UUID.class)
                        .list();
        if (owners.stream().allMatch(id::equals))
            throw Refusal.of(
                    ErrorCode.LAST_OWNER,
                    "An organisation needs at least one owner. Make someone else an owner first.");
    }

    @Transactional(readOnly = true)
    public List<Invitation> invitations() {
        access.require(Permission.PEOPLE);
        return jdbc.sql(
                        """
                        SELECT id, email, role, expires_at FROM invitation
                         WHERE organisation_id = ? AND accepted_at IS NULL AND expires_at > clock_timestamp()
                         ORDER BY created_at DESC, id LIMIT 200
                        """)
                .param(access.organisation())
                .query((row, n) ->
                        new Invitation(
                                row.getObject(1, UUID.class),
                                row.getString(2),
                                Role.valueOf(row.getString(3)),
                                row.getTimestamp(4).toInstant(),
                                null))
                .list();
    }

    /** The secret leaves AERIS once, inside the link. The database keeps only its fingerprint. */
    @Transactional
    public Invitation invite(String key, String email, Role role) {
        access.require(Permission.PEOPLE);
        String address = email.strip();
        byte[] random = new byte[32];
        RANDOM.nextBytes(random);
        String secret = Base64.getUrlEncoder().withoutPadding().encodeToString(random);
        List<Boolean> created = new ArrayList<>();
        Invitation invitation =
                once.answer(
                        "invite",
                        key,
                        List.of(address, role),
                        Invitation.class,
                        () -> {
                            created.add(true);
                            return save(address, role, secret);
                        });
        // A repeated request gets the invitation without the link, because AERIS does not know it
        // any more.
        if (created.isEmpty()) return invitation;
        return new Invitation(
                invitation.id(),
                invitation.email(),
                invitation.role(),
                invitation.expiresAt(),
                website + "/join/" + secret);
    }

    private Invitation save(String email, Role role, String secret) {
        boolean known =
                jdbc.sql(
                                """
                                SELECT EXISTS (SELECT 1 FROM invitation WHERE organisation_id = ? AND lower(email) = lower(?)
                                                  AND accepted_at IS NULL AND expires_at > clock_timestamp())
                                    OR EXISTS (SELECT 1 FROM membership m JOIN person p ON p.id = m.person_id
                                                WHERE m.organisation_id = ? AND m.ended_at IS NULL AND lower(p.email) = lower(?))
                                """)
                        .params(access.organisation(), email, access.organisation(), email)
                        .query(Boolean.class)
                        .single();
        if (known)
            throw Refusal.of(
                    ErrorCode.ALREADY_EXISTS,
                    "email",
                    "This person belongs to your organisation already, or has an open invitation.");
        return jdbc.sql(
                        """
                        INSERT INTO invitation (id, organisation_id, email, role, token_sha256, invited_by, expires_at)
                        VALUES (?, ?, ?, ?, ?, ?, clock_timestamp() + interval '7 days') RETURNING id, expires_at
                        """)
                .params(
                        UuidV7.generate(),
                        access.organisation(),
                        email,
                        role.name(),
                        sha256(secret),
                        access.person())
                .query((row, n) ->
                        new Invitation(
                                row.getObject(1, UUID.class),
                                email,
                                role,
                                row.getTimestamp(2).toInstant(),
                                null))
                .single();
    }

    @Transactional
    public void withdraw(UUID id) {
        access.require(Permission.PEOPLE);
        int changed =
                jdbc.sql(
                                """
                                UPDATE invitation SET expires_at = greatest(clock_timestamp(), created_at + interval '1 microsecond')
                                 WHERE id = ? AND organisation_id = ? AND accepted_at IS NULL AND expires_at > clock_timestamp()
                                """)
                        .params(id, access.organisation())
                        .update();
        if (changed == 0) throw Refusal.notFound("This open invitation");
    }

    private static final String FLEET =
            """
            SELECT f.id, f.code, f.name, (SELECT count(*) FROM drone d WHERE d.fleet_id = f.id AND d.status <> 'RETIRED') AS drones
              FROM fleet f WHERE f.organisation_id = ?
            """;

    private static Fleet fleet(java.sql.ResultSet row, int n) throws java.sql.SQLException {
        return new Fleet(
                row.getObject(1, UUID.class), row.getString(2), row.getString(3), row.getInt(4));
    }

    @Transactional(readOnly = true)
    public List<Fleet> fleets() {
        access.require(Permission.READ);
        return jdbc.sql(FLEET + " ORDER BY lower(f.name), f.id LIMIT 500")
                .param(access.organisation())
                .query(IdentityService::fleet)
                .list();
    }

    private Fleet fleet(UUID id) {
        return jdbc.sql(FLEET + " AND f.id = ?")
                .params(access.organisation(), id)
                .query(IdentityService::fleet)
                .optional()
                .orElseThrow(() -> Refusal.notFound("This fleet"));
    }

    @Transactional
    public Fleet addFleet(String key, String code, String name) {
        access.require(Permission.FLEETS);
        return once.answer(
                "add fleet",
                key,
                List.of(code, name),
                Fleet.class,
                () -> {
                    UUID id = UuidV7.generate();
                    int added =
                            jdbc.sql(
                                            "INSERT INTO fleet (id, organisation_id, code, name) VALUES (?, ?, ?, ?) ON CONFLICT (organisation_id, code) DO NOTHING")
                                    .params(id, access.organisation(), code, name.strip())
                                    .update();
                    if (added == 0)
                        throw Refusal.of(
                                ErrorCode.ALREADY_EXISTS,
                                "code",
                                "There is already a fleet with this code.");
                    return fleet(id);
                });
    }

    @Transactional
    public Fleet renameFleet(UUID id, String name) {
        access.require(Permission.FLEETS);
        fleet(id);
        jdbc.sql("UPDATE fleet SET name = ? WHERE id = ?").params(name.strip(), id).update();
        return fleet(id);
    }

    private static String sha256(String text) {
        try {
            return HexFormat.of()
                    .formatHex(
                            MessageDigest.getInstance("SHA-256")
                                    .digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
