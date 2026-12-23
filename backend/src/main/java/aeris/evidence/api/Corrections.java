package aeris.evidence.api;

import java.util.UUID;

/** Puts mistakes right without hiding them. */
public interface Corrections {
    /** `right` is the complete right test. The wrong one stays readable, with the reason, and no longer counts. */
    Evidence correct(UUID wrong, String key, String reason, NewEvidence right);

    /**
     * Takes a test back that should never have been at this battery. When it belongs to another one, AERIS stores it
     * there again: `belongsTo` is what stands on that battery, or nothing.
     */
    Withdrawn withdraw(UUID wrong, String key, String reason, String belongsTo);

    /** @param moved the same test at the right battery, if somebody named one */
    record Withdrawn(Evidence evidence, Evidence moved) {}
}
