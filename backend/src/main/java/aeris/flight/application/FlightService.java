package aeris.flight.application;

import aeris.assessment.api.Standing;
import aeris.assessment.api.Standings;
import aeris.flight.api.FlightNow;
import aeris.flight.api.FlightNow.Grounded;
import aeris.flight.api.Flights;
import aeris.flight.api.Leg;
import aeris.flight.api.Leg.Doing;
import aeris.flight.api.Leg.Place;
import aeris.flight.api.LegBegan;
import aeris.flight.api.LegNews;
import aeris.flight.domain.Autopilot;
import aeris.flight.domain.Autopilot.Refused;
import aeris.flight.domain.Autopilot.Sticks;
import aeris.flight.internal.FlightStore;
import aeris.flight.internal.FlightStore.Battery;
import aeris.flight.internal.FlightStore.Craft;
import aeris.flight.internal.FlightStore.Due;
import aeris.flight.internal.FlightStore.Flight;
import aeris.identity.api.Access;
import aeris.identity.api.Permission;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.UuidV7;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.UnaryOperator;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A simulated drone flies, and everybody who looks at it sees the same. Only drones of a demo organisation do that: in the
 * history of a real battery there is no room for flights that never happened.
 */
@Service
public class FlightService implements Flights {
    public enum Order {
        TAKE_OFF,
        STEER,
        STOP,
        GO_ON,
        LAND
    }

    /** The flight is over, and its batteries shall remember it. */
    public record Landed(
            UUID drone, UUID flight, UUID pilot, List<UUID> batteries, Leg first, Leg last) {}

    private final Access access;
    private final FlightStore store;
    private final Standings standings;
    private final Clock clock;
    private final ApplicationEventPublisher events;

    FlightService(
            Access access,
            FlightStore store,
            Standings standings,
            Clock clock,
            ApplicationEventPublisher events) {
        this.access = access;
        this.store = store;
        this.standings = standings;
        this.clock = clock;
        this.events = events;
    }

    /** Whole thousandths of a second, because browsers count in them. */
    private Instant now() {
        return clock.instant().truncatedTo(ChronoUnit.MILLIS);
    }

    @Transactional(readOnly = true)
    @Override
    public FlightNow look(UUID drone) {
        access.require(Permission.READ);
        Craft craft = craft(drone);
        List<FlightNow.Battery> batteries = batteries(craft);
        Flight flight = store.newest(drone).orElse(null);
        List<Leg> path = flight == null ? List.of() : store.legs(flight.id());
        return new FlightNow(
                drone,
                craft.code(),
                craft.ours(),
                now(),
                flight == null ? null : flight.id(),
                flight == null ? null : flight.pilot(),
                path.isEmpty() ? null : path.getLast(),
                path,
                batteries,
                drain(batteries),
                grounded(craft));
    }

    /** The weakest battery counts, because it is empty first. */
    private static double drain(List<FlightNow.Battery> batteries) {
        return Autopilot.drain(
                batteries.stream()
                        .map(FlightNow.Battery::percent)
                        .filter(Objects::nonNull)
                        .min(Double::compare)
                        .orElse(null));
    }

    private Craft craft(UUID drone) {
        return store.craft(drone).orElseThrow(() -> Refusal.notFound("This drone"));
    }

    private List<FlightNow.Battery> batteries(Craft craft) {
        Map<UUID, Standing> all =
                standings.of(craft.batteries().stream().map(Battery::id).toList());
        return craft.batteries().stream()
                .map(b -> {
                    Standing standing = all.get(b.id());
                    var left =
                            standing == null || standing.health() == null
                                    ? null
                                    : standing.health().retentionPercent();
                    return new FlightNow.Battery(
                            b.id(), b.code(), left == null ? null : left.doubleValue());
                })
                .toList();
    }

    private static Grounded grounded(Craft craft) {
        if (!craft.demo() || !craft.ours()) return Grounded.REAL_DRONE;
        if (!craft.inUse()) return Grounded.OUT_OF_USE;
        if (craft.batteries().isEmpty()) return Grounded.NO_BATTERY;
        return craft.empty() > 0 ? Grounded.PLACE_EMPTY : null;
    }

    /**
     * One order of a person. Whoever took off steers. Stopping and landing is open to everybody who may change what is in
     * the drone, because nobody asks for a name when something has to stop.
     *
     * @param charge what is in the battery at the start, in per cent
     */
    @Transactional
    public LegNews order(UUID drone, Order order, Double charge, Sticks sticks) {
        access.require(Permission.PART_CHANGE);
        craft(drone);
        store.hold(drone);
        Instant now = now();
        if (order == Order.TAKE_OFF) return takeOff(drone, charge == null ? 100 : charge, now);
        Flight flight =
                store.newest(drone)
                        .filter(f -> f.landed() == null)
                        .orElseThrow(() -> cannot("The drone is on the ground."));
        if (order == Order.STEER && !isPilot(flight))
            throw cannot(
                    "%s flies this drone. You can stop it or let it land."
                            .formatted(
                                    flight.pilot() == null
                                            ? "Somebody else"
                                            : flight.pilot().name()));
        Leg leg = catchUp(flight, now);
        return news(flight, go(flight, leg, before -> give(before, order, sticks, now)));
    }

    private LegNews news(Flight flight, Leg leg) {
        return new LegNews(now(), flight.id(), flight.pilot(), leg);
    }

    private boolean isPilot(Flight flight) {
        return flight.pilot() != null && flight.pilot().id().equals(access.person());
    }

    private static Leg give(Leg leg, Order order, Sticks sticks, Instant now) {
        return switch (order) {
            case STEER -> Autopilot.steer(leg, sticks, now);
            case STOP -> Autopilot.stop(leg, now);
            case GO_ON -> Autopilot.goOn(leg, now);
            case LAND -> Autopilot.land(leg, now);
            case TAKE_OFF -> throw new IllegalArgumentException("It flies already");
        };
    }

    private LegNews takeOff(UUID drone, double charge, Instant now) {
        Craft craft = craft(drone);
        Grounded why = grounded(craft);
        if (why != null)
            throw cannot(
                    switch (why) {
                        case REAL_DRONE ->
                                "Only drones of an organisation with sample data fly here, because these flights never happen.";
                        case OUT_OF_USE -> craft.code() + " is out of use.";
                        case NO_BATTERY -> "There is no battery in " + craft.code() + ".";
                        case PLACE_EMPTY ->
                                "Something is missing in "
                                        + craft.code()
                                        + ". Every battery and every motor has to be in its place.";
                    });
        Flight last = store.newest(drone).orElse(null);
        // Somebody was faster, and it flies.
        if (last != null && last.landed() == null) return news(last, catchUp(last, now));
        Leg first;
        try {
            first =
                    Autopilot.takeOff(
                            last == null ? Place.PAD : store.last(last.id()).place(),
                            charge,
                            drain(batteries(craft)),
                            now);
        } catch (Refused no) {
            throw cannot(no.getMessage());
        }
        UUID id = UuidV7.generate();
        store.begin(id, drone, access.person(), now);
        store.add(id, first);
        Flight flight = store.newest(drone).orElseThrow();
        tell(flight, first);
        return news(flight, first);
    }

    /** What has happened by itself since the last leg. Usually nothing, because the clock comes at the right moment. */
    private Leg catchUp(Flight flight, Instant now) {
        Leg leg = store.last(flight.id());
        while (leg.overAt(now)) leg = go(flight, leg, Autopilot::after);
        return leg;
    }

    private Leg go(Flight flight, Leg leg, UnaryOperator<Leg> what) {
        Leg next;
        try {
            next = what.apply(leg);
        } catch (Refused no) {
            throw cannot(no.getMessage());
        }
        if (next == leg) return leg;
        store.add(flight.id(), next);
        if (next.doing() == Doing.LANDED) {
            store.end(flight.id(), next.since());
            events.publishEvent(
                    new Landed(
                            flight.drone(),
                            flight.id(),
                            flight.pilot() == null ? null : flight.pilot().id(),
                            craft(flight.drone()).batteries().stream().map(Battery::id).toList(),
                            store.first(flight.id()),
                            next));
        }
        tell(flight, next);
        return next;
    }

    private void tell(Flight flight, Leg leg) {
        events.publishEvent(new LegBegan(flight.drone(), flight.id(), flight.pilot(), leg));
    }

    /** Every drone in the air, of all organisations, and when something happens to it by itself. For the clock. */
    @Transactional(readOnly = true)
    public List<Due> inTheAir() {
        return store.inTheAir();
    }

    /**
     * The clock says that a leg is over.
     *
     * @param due the moment for which it was set. A computer puts its time right now and then, and
     *     this moment can seem to be still to come. Nobody wakes the flight again, so it counts
     */
    @Transactional
    public void goOn(UUID drone, Instant due) {
        store.hold(drone);
        Instant now = now().isBefore(due) ? due : now();
        store.newest(drone).filter(f -> f.landed() == null).ifPresent(f -> catchUp(f, now));
    }

    private static Refusal cannot(String why) {
        return Refusal.of(ErrorCode.DRONE_CANNOT, why);
    }
}
