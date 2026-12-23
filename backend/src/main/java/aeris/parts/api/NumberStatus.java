package aeris.parts.api;

/** DISPUTED: a second part of the same model carries this number. WRONG: somebody typed it wrong. */
public enum NumberStatus {
    ACTIVE,
    UNREADABLE,
    REPLACED,
    DISPUTED,
    WRONG;

    /** Does the number still belong to the part? */
    public boolean counts() {
        return this == ACTIVE || this == DISPUTED;
    }
}
