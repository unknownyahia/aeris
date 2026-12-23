package aeris.passport.domain;

import aeris.assessment.api.Health;
import aeris.evidence.api.Basis;
import aeris.evidence.api.ModelDocument;
import aeris.parts.api.BatteryUnit.EuStatus;
import aeris.parts.api.PartType;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Everything that AERIS knows about one battery, for its passport. What nobody knows is empty.
 *
 * @param address what the code on its label opens. It is the name of the battery for everybody outside
 * @param numbers of the maker, those that count now
 * @param madeIn the first day of the month
 * @param status nothing when nobody has said anything about this one battery
 * @param inspections how often somebody looked at it and wrote that down
 * @param newest the newest value of each property, by the name of the property. A simulated one only when there is no other
 * @param first the same for the oldest value: what the battery could do when it was new, as far as somebody measured it
 * @param healthTest the test that `health` comes from
 */
public record BatteryFacts(
        UUID id,
        String code,
        String address,
        PartType type,
        List<String> numbers,
        LocalDate madeIn,
        String madeAt,
        String batch,
        LocalDate firstUse,
        EuStatus status,
        int inspections,
        Map<String, Reading> newest,
        Map<String, Reading> first,
        Health health,
        UUID healthTest,
        List<Document> documents) {

    public record Reading(BigDecimal value, String unit, Basis basis, Instant at, UUID test) {}

    /** A document of the model. This person may open it, otherwise it would not be here. */
    public record Document(UUID file, String name, String mediaType, ModelDocument.Kind kind) {}

    /** Only what somebody has really measured. A made-up number is no reason to say how far a battery has aged. */
    Reading measured(String property) {
        Reading reading = newest.get(property);
        return reading != null && reading.basis() == Basis.MEASURED ? reading : null;
    }

    boolean hasHealth() {
        return health != null && health.status() == Health.Status.VALID;
    }
}
