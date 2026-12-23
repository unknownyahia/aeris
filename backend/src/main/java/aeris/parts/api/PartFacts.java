package aeris.parts.api;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.NavigableMap;
import java.util.Optional;
import java.util.UUID;

/**
 * What other modules need to know about a part.
 *
 * @param madeOn the first day of the month it was made in, if anybody knows it
 * @param ratedCapacityAh what the maker states for a new one, if the battery model is filled in
 * @param newElectronics when it got new electronics, each with the cycles that these do not know. Mostly empty
 */
public record PartFacts(
        UUID id,
        String code,
        UUID typeId,
        String category,
        Instant createdAt,
        LocalDate madeOn,
        BigDecimal ratedCapacityAh,
        NavigableMap<Instant, Integer> newElectronics) {
    /** The cycles that the display leaves out at this moment. Empty when the battery had its first electronics then. */
    public Optional<Integer> cyclesBefore(Instant moment) {
        return Optional.ofNullable(newElectronics.floorEntry(moment)).map(e -> e.getValue());
    }
}
