package aeris.identity.api;

/** How many to-dos wait for the person who is asking. The number stands on every page, so it is counted once. */
public interface OpenWork {
    int count();
}
