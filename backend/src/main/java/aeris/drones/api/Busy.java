package aeris.drones.api;

import java.util.Optional;
import java.util.UUID;

/** Another module may know why nobody can work on a drone right now. It is asked before every change of what is in it. */
public interface Busy {
    /** The reason in one or two sentences, and what to do. */
    Optional<String> now(UUID drone);
}
