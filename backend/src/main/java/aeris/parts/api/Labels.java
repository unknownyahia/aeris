package aeris.parts.api;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** What stands on the parts. */
public interface Labels {
    /** The label that works stands first, then the older ones. At most 20. */
    List<Label> of(UUID part);

    /** The part behind what somebody scanned or typed, when its label works and the person may see it. */
    Optional<UUID> find(String text);
}
