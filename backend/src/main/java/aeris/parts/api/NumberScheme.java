package aeris.parts.api;

/** Where a number stands: on the plate of the maker, in the electronics, in a code of GS1, or somewhere else. */
public enum NumberScheme {
    MAKER_SERIAL,
    ELECTRONICS_ID,
    GS1_DIGITAL_LINK,
    OTHER
}
