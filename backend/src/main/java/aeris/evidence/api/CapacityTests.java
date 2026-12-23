package aeris.evidence.api;

import java.util.List;
import java.util.UUID;

/** What the calculation of health needs from the tests. */
public interface CapacityTests {
    /** In the order in which they were asked for. */
    List<CapacityTest> get(List<UUID> evidenceIds);

    /** Capacity tests of this organisation that followed the protocol and that no later one corrects. */
    List<UUID> with(ProtocolName protocol);

    /** Capacity tests that no later one corrects, on all parts of this model that this organisation may test. */
    List<UUID> ofModel(UUID partTypeId);
}
