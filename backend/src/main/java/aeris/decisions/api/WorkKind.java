package aeris.decisions.api;

import aeris.identity.api.Permission;

/** What can need a person. The order is the order of the work queue. */
public enum WorkKind {
    DECISION_NEEDED(Permission.DECIDE),
    TAKE_OUT(Permission.PART_CHANGE),
    IDENTITY_DISPUTED(Permission.ASSET_ADD),
    FILE_BLOCKED(Permission.EVIDENCE_ADD),
    SAME_SLIP(Permission.EVIDENCE_CORRECT),
    TEST_DUE(Permission.EVIDENCE_ADD),
    OUTCOME_MISSING(Permission.DECIDE);

    private final Permission solves;

    WorkKind(Permission solves) {
        this.solves = solves;
    }

    /** Whoever has this permission can solve it. */
    public Permission solves() {
        return solves;
    }
}
