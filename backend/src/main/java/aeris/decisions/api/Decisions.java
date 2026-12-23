package aeris.decisions.api;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** The door to the decisions for other modules. */
public interface Decisions {
    /** The newest decision about a part that nobody has replaced, by its owner of today. */
    Optional<Decision> latest(UUID part);

    /** The same for many parts with one question, by part. */
    Map<UUID, Decision> latest(Collection<UUID> parts);

    /** Decisions with these ids, as far as this organisation may see them. */
    Map<UUID, Decision> with(Collection<UUID> ids);

    /** All decisions about a part, the newest first. */
    List<Decision> about(UUID part);
}
