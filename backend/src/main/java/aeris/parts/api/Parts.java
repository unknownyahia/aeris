package aeris.parts.api;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** The door to the parts for other modules. */
public interface Parts {
    /**
     * The part with this id, or the one that carries this code or this number of the maker. For devices, which know a
     * battery only by what stands on it. Two parts with the same number are refused.
     */
    UUID called(String name);

    /**
     * The same for many names, asked at once: every part that a name can mean, also those to which this organisation may add
     * nothing. Without a part nobody knows the name, and with two nobody can say which one it was.
     */
    Map<String, List<Called>> called(Collection<String> names);

    /** Parts with a name that looks nearly the same: an O for a 0, an I for a 1. Only for a hint. */
    Map<String, List<Called>> nearly(Collection<String> names);

    /** @param mayTest this organisation may add tests to it, and does not only see it */
    record Called(UUID id, String code, boolean mayTest) {}

    /** The part, if this organisation may see it. Otherwise it does not exist. */
    PartFacts get(UUID partId);

    /** The same for many parts, asked at once. What this organisation may not see is left out. */
    Map<UUID, PartFacts> get(Collection<UUID> partIds);

    /**
     * The part, if this organisation has it in hand and it is in use, so that it can go into a drone. A guest may see a
     * part and even test it, and still it is not here.
     */
    PartFacts inHand(UUID partId);

    /**
     * The part, if this organisation may add tests to it. Tests of one part are stored one after the other: the
     * second one waits until the transaction of the first one is finished.
     */
    PartFacts forTesting(UUID partId);

    /** The same for many parts, asked at once. One that is not allowed, and none of them is. */
    Map<UUID, PartFacts> forTesting(Collection<UUID> partIds);
}
