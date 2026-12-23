package aeris.drones.application;

import aeris.drones.internal.PlaceStore;
import aeris.drones.internal.PlaceStore.DroneNow;
import aeris.drones.internal.PlaceStore.Entry;
import aeris.drones.internal.PlaceStore.Line;
import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Work on a drone that moves no part: somebody looked at it, cleaned it, repaired it or gave it a new program. */
@Service
public class MaintenanceService {
    public enum Kind {
        INSPECTION,
        CLEANING,
        REPAIR,
        UPDATE,
        OTHER
    }

    /**
     * @param slot the place whose part it was about. Empty: the drone itself
     * @param what one sentence that stands in the history
     * @param at when it was done. Empty: now
     */
    public record Work(Kind kind, String slot, String what, Instant at) {}

    public record Recorded(UUID id, Instant at, long version) {}

    private record Asked(UUID drone, Work work) {}

    /** The clock of a phone goes a little wrong. */
    private static final Duration WRONG_CLOCK = Duration.ofMinutes(1);

    private final Access access;
    private final Once once;
    private final PlaceStore store;
    private final PlaceService places;

    MaintenanceService(Access access, Once once, PlaceStore store, PlaceService places) {
        this.access = access;
        this.once = once;
        this.store = store;
        this.places = places;
    }

    @Transactional
    public Recorded record(UUID drone, String key, Work work) {
        access.require(Permission.PART_CHANGE);
        return once.answer(
                "record maintenance",
                key,
                new Asked(drone, work),
                Recorded.class,
                () -> write(drone, work));
    }

    private Recorded write(UUID drone, Work work) {
        if (!store.hold(drone)) throw Refusal.notFound("This drone");
        DroneNow now =
                store.drone(drone, work.slot()).orElseThrow(() -> Refusal.notFound("This drone"));
        if (now.retired())
            throw Refusal.of(
                    ErrorCode.PART_NOT_AVAILABLE,
                    now.code() + " is out of use. Nobody works on it any more.");
        places.mustBeFree(drone, now.code());
        if (work.slot() != null && now.category() == null)
            throw Refusal.notFound("This place in the drone");
        Instant clock = store.clock();
        Instant at = work.at() == null || work.at().isAfter(clock) ? clock : work.at();
        if (work.at() != null && work.at().isAfter(clock.plus(WRONG_CLOCK)))
            throw Refusal.of(
                    ErrorCode.FUTURE_OBSERVATION,
                    "at",
                    "This time has not come yet. Look at the day and the time.");
        if (at.isBefore(store.ownedSince(drone)))
            throw Refusal.of(
                    ErrorCode.OUT_OF_RANGE,
                    "at",
                    "%s was not with you yet at this time.".formatted(now.code()));
        if (work.slot() != null) {
            Instant since =
                    store.filledSince(drone, work.slot())
                            .orElseThrow(() ->
                                    Refusal.of(
                                            ErrorCode.PART_NOT_AVAILABLE,
                                            "slot",
                                            "There is nothing in this place."));
            if (at.isBefore(since))
                throw Refusal.of(
                        ErrorCode.OUT_OF_RANGE,
                        "at",
                        "Another part was in this place at that time.");
        }
        Line line =
                store.maintained(
                        drone,
                        work.slot(),
                        work.kind().name(),
                        new Entry(access.current(), at, clock, work.what().strip()));
        return new Recorded(line.id(), at, line.version());
    }
}
