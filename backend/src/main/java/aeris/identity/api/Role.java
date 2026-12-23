package aeris.identity.api;

import static aeris.identity.api.Permission.*;

import java.util.Collections;
import java.util.EnumSet;
import java.util.Set;

/** The one table that says which role may do what. It is the same as in docs/access.md. */
public enum Role {
    OWNER(EnumSet.allOf(Permission.class)),
    FLEET_MANAGER(EnumSet.complementOf(EnumSet.of(PEOPLE))),
    // A technician also corrects tests, but only the own ones within 24 hours: see the evidence
    // module.
    TECHNICIAN(EnumSet.of(READ, ASSET_ADD, PART_CHANGE, EVIDENCE_ADD)),
    ASSESSOR(EnumSet.of(READ, EVIDENCE_ADD, EVIDENCE_CORRECT, SETUP, DECIDE, EXPORT)),
    AUDITOR(EnumSet.of(READ, EXPORT));

    private final Set<Permission> permissions;

    Role(Set<Permission> permissions) {
        this.permissions = Collections.unmodifiableSet(permissions);
    }

    public Set<Permission> permissions() {
        return permissions;
    }
}
