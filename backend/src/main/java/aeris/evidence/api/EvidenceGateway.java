package aeris.evidence.api;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * The only door through which a test gets into AERIS, whether it comes from a form, a file, a device or the simulator.
 * It checks everything, stores the test and tells the other modules in the same transaction.
 */
public interface EvidenceGateway {
    /**
     * Stores what a person or a device sends. `part` is its id, or what stands on it: the own code or a number of the
     * maker. `key` is the one-time key of the request: the same key again gives the first answer.
     */
    Evidence add(String part, String key, NewEvidence test);

    /**
     * Only for the simulator, in a transaction of its own. AERIS adds the source by itself and marks everything as
     * simulated. `flight` names the flight, so the same one never counts twice.
     */
    Evidence addSimulatedFlight(
            UUID partId, String flight, Instant landedAt, List<EvidenceValue> values);
}
