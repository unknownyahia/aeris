package aeris.drones.api;

import java.util.Optional;
import java.util.UUID;

/** Another module may know why a part must not go into a drone. It is asked before every part that goes in. */
public interface Objections {
    /** The reason in one or two sentences for the person who wants to put it in, and what to do. */
    Optional<String> against(UUID part);
}
