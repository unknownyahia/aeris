package aeris.assessment.api;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Answers for many parts with one question to the database. */
public interface Standings {
    Map<UUID, Standing> of(Collection<UUID> parts);

    /** Only how much is left, for counting and sorting thousands. A part without a number is not in it. */
    Map<UUID, BigDecimal> percent(Collection<UUID> parts);

    /** Only good, worn or weak. */
    default Map<UUID, Health.Word> words(Collection<UUID> parts) {
        Map<UUID, Health.Word> words = new HashMap<>();
        percent(parts).forEach((part, percent) -> words.put(part, Health.Word.of(percent)));
        return words;
    }

    /** Only the day of the next test, for thousands. A part that was never tested is not in it. */
    Map<UUID, LocalDate> due(Collection<UUID> parts);

    /** What supports the health of this part, what speaks against it, and what is missing. Empty without a number. */
    List<Finding> findings(UUID part, Health health);

    /** Results as they were on their day, by their own id. */
    Map<UUID, Health> results(Collection<UUID> assessments);

    default Standing of(UUID part) {
        return of(List.of(part)).getOrDefault(part, Standing.UNTESTED);
    }
}
