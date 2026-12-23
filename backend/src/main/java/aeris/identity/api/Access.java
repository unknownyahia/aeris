package aeris.identity.api;

import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** The first line of every public service method asks here: `access.require(Permission.EVIDENCE_ADD)`. */
@Component
public class Access {
    private static final Set<Permission> DEVICE = Set.of(Permission.EVIDENCE_ADD);
    private final ActorScope scope;

    public Access(ActorScope scope) {
        this.scope = scope;
    }

    public void require(Permission permission) {
        organisation();
        if (!has(permission))
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING,
                    "Your role does not allow this. The owner of your organisation can change your role.");
    }

    public boolean has(Permission permission) {
        return permissions().contains(permission);
    }

    public Set<Permission> permissions() {
        Actor actor = scope.current();
        if (actor.device() != null) return DEVICE;
        return actor.role() == null ? Set.of() : actor.role().permissions();
    }

    /** The person behind this request. Background jobs and devices have none and never come here. */
    public UUID person() {
        UUID person = scope.current().person();
        if (person == null) throw Refusal.of(ErrorCode.SIGN_IN_REQUIRED, "Sign in first.");
        return person;
    }

    public Actor current() {
        return scope.current();
    }

    public UUID organisation() {
        UUID organisation = scope.current().organisation();
        if (organisation == null)
            throw Refusal.of(
                    ErrorCode.ORGANISATION_REQUIRED,
                    scope.current().memberships().isEmpty()
                            ? "You do not belong to an organisation yet. Create one, or use an invitation."
                            : "You belong to several organisations. Say which one with the header X-Organisation.");
        return organisation;
    }
}
