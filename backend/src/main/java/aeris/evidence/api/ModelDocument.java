package aeris.evidence.api;

import aeris.identity.api.PersonShort;
import java.time.Instant;

/** A document next to a battery model, for example the declaration of conformity. */
public record ModelDocument(
        StoredFile file, Kind kind, Access access, Instant addedAt, PersonShort person) {
    /** Who may open it: everybody who scans a label, whoever has such a battery, or only an authority that asks. */
    public enum Access {
        PUBLIC,
        LEGITIMATE_INTEREST,
        AUTHORITY
    }

    /** What it is decides who may open it (Annex XIII of the EU Batteries Regulation), so nobody chooses wrongly. */
    public enum Kind {
        DECLARATION_OF_CONFORMITY(Access.PUBLIC),
        DUE_DILIGENCE(Access.PUBLIC),
        WASTE_INFORMATION(Access.PUBLIC),
        DISMANTLING(Access.LEGITIMATE_INTEREST),
        SAFETY(Access.LEGITIMATE_INTEREST),
        SPARE_PARTS(Access.LEGITIMATE_INTEREST),
        TEST_REPORT(Access.AUTHORITY),
        OTHER(Access.LEGITIMATE_INTEREST);

        private final Access access;

        Kind(Access access) {
            this.access = access;
        }

        public Access access() {
            return access;
        }
    }
}
