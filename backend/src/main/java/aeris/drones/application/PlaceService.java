package aeris.drones.application;

import aeris.drones.api.Busy;
import aeris.drones.api.Objections;
import aeris.drones.api.PlacesChanged;
import aeris.drones.internal.PlaceStore;
import aeris.drones.internal.PlaceStore.DroneNow;
import aeris.drones.internal.PlaceStore.Entry;
import aeris.drones.internal.PlaceStore.Line;
import aeris.identity.api.Access;
import aeris.identity.api.Actor;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.parts.api.PartFacts;
import aeris.parts.api.PartShort;
import aeris.parts.api.Parts;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.time.Duration;
import java.time.Instant;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What is in one place of a drone from now on. One question for three things that people do: put in, swap, take out.
 * Whoever swaps batteries in a field cares about what is in the drone now, and not about how a program calls it.
 */
@Service
public class PlaceService {
    /**
     * @param part what is in there now. Empty: nothing
     * @param at when it was done. Empty: now
     * @param takeFrom the drone that the part is still in, as the person has read. It comes out there too
     */
    public record Content(UUID part, Instant at, UUID takeFrom, String reason) {}

    public record DroneShort(UUID id, String code) {}

    public record Change(
            UUID id, Instant at, long version, PartShort out, PartShort in, DroneShort cameFrom) {}

    private record Asked(UUID drone, String slot, long seen, Content content) {}

    /** The clock of a phone goes a little wrong. What is less than a minute away counts as now. */
    private static final Duration WRONG_CLOCK = Duration.ofMinutes(1);

    private final Access access;
    private final Once once;
    private final Parts parts;
    private final PlaceStore store;
    private final List<Objections> objections;
    private final List<Busy> busy;
    private final ApplicationEventPublisher events;

    PlaceService(
            Access access,
            Once once,
            Parts parts,
            PlaceStore store,
            List<Objections> objections,
            List<Busy> busy,
            ApplicationEventPublisher events) {
        this.access = access;
        this.once = once;
        this.parts = parts;
        this.store = store;
        this.objections = objections;
        this.busy = busy;
        this.events = events;
    }

    /** `seen` is the version of the drone that the person has looked at. */
    @Transactional
    public Change fill(UUID drone, String slot, long seen, String key, Content content) {
        access.require(Permission.PART_CHANGE);
        return once.answer(
                "fill a place",
                key,
                new Asked(drone, slot, seen, content),
                Change.class,
                () -> change(drone, slot, seen, content));
    }

    private Change change(UUID drone, String slot, long seen, Content content) {
        // Two people who move batteries between the same two drones wait for each other, always in
        // the same order.
        Stream.of(drone, content.takeFrom())
                .filter(Objects::nonNull)
                .distinct()
                .sorted()
                .filter(id -> !store.hold(id))
                .findFirst()
                .ifPresent(id -> {
                    throw Refusal.notFound("This drone");
                });
        DroneNow now = store.drone(drone, slot).orElseThrow(() -> Refusal.notFound("This drone"));
        if (now.version() != seen) throw Refusal.versionChanged(now.version());
        if (now.category() == null) throw Refusal.notFound("This place in the drone");
        if (now.retired())
            throw no(now.code() + " is out of use. Nothing can go into it any more.");
        PartShort out = store.inside(drone, slot).orElse(null);
        PartFacts in = content.part() == null ? null : fitting(content.part(), now);
        if (out == null && in == null) throw no("There is nothing in this place any more.");
        if (out != null && in != null && out.id().equals(in.id()))
            throw Refusal.of(ErrorCode.PART_IS_INSTALLED, in.code() + " is in this place already.");
        DroneNow from = in == null ? null : stillIn(in, content.takeFrom());
        mustBeFree(now.id(), now.code());
        if (from != null) mustBeFree(from.id(), from.code());
        Moment moment = when(content.at(), Stream.of(now, from).filter(Objects::nonNull).toList());
        if (from != null)
            store.fill(
                    from.id(),
                    from.category(),
                    null,
                    moment.entry(access.current(), "It went into " + now.code()));
        Line line =
                store.fill(
                        drone,
                        slot,
                        in == null ? null : in.id(),
                        moment.entry(access.current(), content.reason()));
        events.publishEvent(
                new PlacesChanged(
                        Stream.of(drone, content.takeFrom())
                                .filter(Objects::nonNull)
                                .collect(Collectors.toSet()),
                        Stream.of(out == null ? null : out.id(), in == null ? null : in.id())
                                .filter(Objects::nonNull)
                                .collect(Collectors.toSet())));
        return new Change(
                line.id(),
                moment.at(),
                line.version(),
                out,
                in == null ? null : store.named(in.id()),
                from == null ? null : new DroneShort(from.id(), from.code()));
    }

    /** Everything comes out, because the drone goes out of use. The caller holds the drone. */
    @Transactional
    void empty(UUID drone, String reason) {
        access.require(Permission.PART_CHANGE);
        mustBeFree(drone, store.drone(drone, null).orElseThrow().code());
        Map<String, UUID> filled = store.filled(drone);
        for (String slot : filled.keySet()) {
            Instant now = store.now(drone);
            store.fill(drone, slot, null, new Entry(access.current(), now, now, reason));
        }
        events.publishEvent(new PlacesChanged(Set.of(drone), Set.copyOf(filled.values())));
    }

    /** Nobody works on a drone while something else happens with it. */
    void mustBeFree(UUID drone, String code) {
        busy.stream()
                .flatMap(b -> b.now(drone).stream())
                .findFirst()
                .ifPresent(why -> {
                    throw Refusal.of(ErrorCode.DRONE_CANNOT, "%s: %s".formatted(code, why));
                });
    }

    /** The part that goes in, when it may. */
    private PartFacts fitting(UUID part, DroneNow drone) {
        PartFacts in = parts.inHand(part);
        if (!in.category().equals(drone.category()))
            throw Refusal.of(
                    ErrorCode.WRONG_PART_CATEGORY,
                    "partId",
                    in.code() + " does not belong in this place of a drone.");
        objections.stream()
                .flatMap(o -> o.against(part).stream())
                .findFirst()
                .ifPresent(why -> {
                    throw no(why);
                });
        return in;
    }

    /** The drone that the part is still in, with the name of its place there as `category`. Empty when it is free. */
    private DroneNow stillIn(PartFacts part, UUID takeFrom) {
        DroneNow there = store.around(part.id()).orElse(null);
        if (there != null && !there.id().equals(takeFrom))
            throw Refusal.of(
                    ErrorCode.PART_IS_INSTALLED,
                    "partId",
                    "%s is still in %s. Look whether it really came out there."
                            .formatted(part.code(), there.code()));
        return there;
    }

    /** When it was done, and when it was written down. */
    private record Moment(Instant at, Instant written) {
        Entry entry(Actor by, String reason) {
            return new Entry(by, at, written, reason);
        }
    }

    /** Out of the one drone and into the other happens at one moment, and not one after the other. */
    private Moment when(Instant at, List<DroneNow> drones) {
        Instant clock = store.clock();
        if (at != null && at.isAfter(clock.plus(WRONG_CLOCK)))
            throw Refusal.of(
                    ErrorCode.FUTURE_OBSERVATION,
                    "at",
                    "This time has not come yet. Look at the day and the time.");
        if (at == null || at.isAfter(clock.minus(WRONG_CLOCK))) {
            Instant now =
                    drones.stream()
                            .map(drone -> store.now(drone.id()))
                            .max(Comparator.naturalOrder())
                            .orElseThrow();
            return new Moment(now, now);
        }
        for (DroneNow drone : drones) {
            Instant last = store.last(drone.id());
            if (last != null && !at.isAfter(last))
                throw Refusal.of(
                        ErrorCode.OUT_OF_RANGE,
                        "at",
                        "Something about %s was written down after this time. Choose a later one, or now."
                                .formatted(drone.code()));
        }
        return new Moment(at, clock);
    }

    private static Refusal no(String why) {
        return Refusal.of(ErrorCode.PART_NOT_AVAILABLE, why);
    }
}
