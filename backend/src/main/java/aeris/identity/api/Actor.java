package aeris.identity.api;

import java.util.List;
import java.util.UUID;

/**
 * Who is asking, for one request or one background job. `person` is empty for background jobs, and `organisation`
 * is empty as long as somebody belongs to none or has not chosen one. `device` is the source of a tester that sends its
 * results itself; then there is no person either.
 */
public record Actor(
        UUID person,
        String issuer,
        String subject,
        String name,
        String email,
        UUID organisation,
        Role role,
        List<Membership> memberships,
        UUID device) {

    public Actor(
            UUID person,
            String issuer,
            String subject,
            String name,
            String email,
            UUID organisation,
            Role role,
            List<Membership> memberships) {
        this(person, issuer, subject, name, email, organisation, role, memberships, null);
    }

    public record Membership(UUID organisation, String name, Role role) {}

    public static final Actor NOBODY =
            new Actor(null, null, null, null, null, null, null, List.of());

    /** A device speaks for one source of one organisation. */
    public static Actor device(UUID source, UUID organisation) {
        return new Actor(null, null, null, null, null, organisation, null, List.of(), source);
    }

    static Actor jobFor(UUID organisation) {
        return jobOf(null, organisation);
    }

    static Actor jobOf(UUID person, UUID organisation) {
        return new Actor(person, null, null, null, null, organisation, null, List.of());
    }
}
