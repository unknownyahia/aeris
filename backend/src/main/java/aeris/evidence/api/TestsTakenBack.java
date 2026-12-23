package aeris.evidence.api;

import java.util.Collection;
import java.util.UUID;

/** Somebody took tests of these parts back, so they no longer count. Whoever listens works inside the same transaction. */
public record TestsTakenBack(Collection<UUID> parts) {}
