package aeris.evidence.api;

/** How AERIS came to know it. The sender never chooses this: it follows from the source. */
public enum Basis {
    MEASURED,
    ESTIMATED,
    DECLARED,
    SIMULATED
}
