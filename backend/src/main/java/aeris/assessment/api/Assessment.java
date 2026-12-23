package aeris.assessment.api;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * One calculated result with everything that went in, so anybody can check it by hand.
 *
 * @param replacedBy the newer result, when the test was corrected or calculated again
 * @param withdrawn somebody took the test back, so this result no longer counts
 */
public record Assessment(
        UUID id,
        UUID partId,
        Health.Kind kind,
        String method,
        String methodVersion,
        Health health,
        List<UUID> evidenceIds,
        Map<String, Object> inputs,
        UUID replacedBy,
        boolean withdrawn) {}
