package aeris.decisions.api;

/** What a person can do with a battery. The order is the one of the page: first what keeps the most of it. */
public enum Route {
    KEEP,
    TEST_AGAIN,
    REUSE,
    REPAIR,
    REFURBISH,
    HARVEST,
    RECYCLE;

    /** Whoever chooses one of these has no reason to test the battery again. */
    public boolean leaves() {
        return this == REUSE || this == HARVEST || this == RECYCLE;
    }

    /** It cannot happen while the battery is in a drone. */
    public boolean outside() {
        return this != KEEP && this != TEST_AGAIN;
    }
}
