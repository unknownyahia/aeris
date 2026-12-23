package aeris.drones.application;

import aeris.drones.api.DroneRegister;
import aeris.drones.internal.DroneStore;
import aeris.drones.internal.DroneStore.Entry;
import aeris.drones.internal.DroneStore.Found;
import aeris.drones.internal.PlaceStore;
import aeris.identity.api.Access;
import aeris.identity.api.Actor;
import aeris.identity.api.Permission;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import aeris.shared.UuidV7;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Which drones there are. Codes and numbers are checked here for a good answer, and once more by the database. */
@Service
class DroneRegisterService implements DroneRegister {
    private final Access access;
    private final DroneStore store;
    private final PlaceStore held;
    private final PlaceService places;

    DroneRegisterService(Access access, DroneStore store, PlaceStore held, PlaceService places) {
        this.access = access;
        this.store = store;
        this.held = held;
        this.places = places;
    }

    @Override
    @Transactional
    public UUID register(UUID model, UUID fleet, Names names) {
        return add(model, fleet, List.of(names), n -> "").getFirst().id();
    }

    @Override
    @Transactional
    public int registerAll(UUID model, UUID fleet, List<Names> drones) {
        return add(model, fleet, drones, n -> "drones." + n + ".").size();
    }

    private interface Line {
        String of(int n);
    }

    private List<Entry> add(UUID model, UUID fleet, List<Names> asked, Line line) {
        access.require(Permission.ASSET_ADD);
        if (!store.modelExists(model))
            throw Refusal.of(
                    ErrorCode.NOT_FOUND,
                    "modelId",
                    "This model does not exist, or not in your organisation.");
        checkFleet(fleet);
        List<Names> drones = asked.stream().map(DroneRegisterService::tidy).toList();
        List<Mistake> mistakes = mistakes(model, drones, null, line);
        if (!mistakes.isEmpty()) throw Refusal.of(mistakes);
        List<Entry> entries =
                drones.stream()
                        .map(names -> new Entry(UuidV7.generate(), UuidV7.generate(), names))
                        .toList();
        Actor actor = access.current();
        store.insert(entries, model, fleet, store.now(), actor.issuer(), actor.subject());
        return entries;
    }

    /** Whoever works with some fleets only would never see a drone again that is in none of them. */
    private void checkFleet(UUID fleet) {
        if (fleet != null && !store.fleetExists(fleet))
            throw Refusal.of(
                    ErrorCode.NOT_FOUND,
                    "fleetId",
                    "This fleet does not exist, or not in your organisation.");
        List<UUID> limit = store.fleetLimit();
        if (!limit.isEmpty() && !limit.contains(fleet))
            throw Refusal.of(
                    ErrorCode.VALUE_MISSING,
                    "fleetId",
                    "You work with some fleets only. Choose one of them.");
    }

    private static Names tidy(Names names) {
        return new Names(
                names.code().strip().toUpperCase(Locale.ROOT), names.serialNumber().strip());
    }

    /** `itself` is the drone that gets the names. A new one has none yet. */
    private List<Mistake> mistakes(UUID model, List<Names> drones, UUID itself, Line line) {
        Set<String> codes =
                new HashSet<>(store.takenCodes(drones.stream().map(Names::code).toList(), itself));
        Map<String, String> numbers =
                new HashMap<>(
                        store.takenNumbers(
                                model, drones.stream().map(Names::serialNumber).toList(), itself));
        List<Mistake> mistakes = new ArrayList<>();
        Map<String, Integer> seen = new HashMap<>();
        for (int n = 0; n < drones.size(); n++) {
            Names drone = drones.get(n);
            Integer before = seen.putIfAbsent("code " + drone.code(), n);
            if (before != null)
                mistakes.add(
                        new Mistake(
                                line.of(n) + "code",
                                ErrorCode.ALREADY_EXISTS,
                                "This code stands in line %d too.".formatted(before + 1)));
            else if (codes.contains(drone.code().toLowerCase(Locale.ROOT)))
                mistakes.add(
                        new Mistake(
                                line.of(n) + "code",
                                ErrorCode.ALREADY_EXISTS,
                                "Your organisation has a drone with this code already."));
            String plain =
                    drone.serialNumber().replaceAll("[^\\p{L}\\p{N}]", "").toUpperCase(Locale.ROOT);
            Integer same = seen.putIfAbsent("number " + plain, n);
            if (plain.isEmpty())
                mistakes.add(
                        new Mistake(
                                line.of(n) + "serialNumber",
                                ErrorCode.VALUE_MISSING,
                                "Type the number that stands on the plate of the drone."));
            else if (same != null)
                mistakes.add(
                        new Mistake(
                                line.of(n) + "serialNumber",
                                ErrorCode.NUMBER_ALREADY_USED,
                                "This number stands in line %d too.".formatted(same + 1)));
            else if (numbers.containsKey(drone.serialNumber()))
                mistakes.add(
                        new Mistake(
                                line.of(n) + "serialNumber",
                                ErrorCode.NUMBER_ALREADY_USED,
                                "%s carries this number already. Look at both plates."
                                        .formatted(numbers.get(drone.serialNumber()))));
        }
        return mistakes;
    }

    @Override
    @Transactional
    public void rename(UUID drone, long seen, Names names, String reason) {
        access.require(Permission.ASSET_ADD);
        Found found = own(drone, seen);
        Names wanted =
                tidy(
                        new Names(
                                names.code() == null ? found.code() : names.code(),
                                names.serialNumber() == null
                                        ? found.serialNumber()
                                        : names.serialNumber()));
        if (wanted.equals(new Names(found.code(), found.serialNumber()))) return;
        List<Mistake> mistakes = mistakes(found.model(), List.of(wanted), drone, n -> "");
        if (!mistakes.isEmpty()) throw Refusal.of(mistakes);
        store.change(drone, wanted, found.fleet(), found.inUse(), reason);
    }

    @Override
    @Transactional
    public void move(UUID drone, long seen, UUID fleet) {
        access.require(Permission.FLEETS);
        Found found = own(drone, seen);
        if (Objects.equals(found.fleet(), fleet)) return;
        checkFleet(fleet);
        store.change(
                drone, new Names(found.code(), found.serialNumber()), fleet, found.inUse(), null);
    }

    @Override
    @Transactional
    public void use(UUID drone, long seen, boolean inUse, boolean takeOut, String reason) {
        access.require(Permission.FLEETS);
        Found found = own(drone, seen);
        if (found.inUse() == inUse) return;
        if (takeOut) places.empty(drone, reason);
        List<String> inside = store.inside(drone);
        if (!inside.isEmpty())
            throw Refusal.of(
                    ErrorCode.PART_IS_INSTALLED,
                    "%s %s still in it. Take that out first, then its history goes on somewhere else."
                            .formatted(
                                    String.join(
                                            ", ", inside.subList(0, Math.min(3, inside.size()))),
                                    inside.size() == 1 ? "is" : "are"));
        store.change(
                drone, new Names(found.code(), found.serialNumber()), found.fleet(), inUse, reason);
    }

    /** The drone, held until the end of the transaction, for its owner. */
    private Found own(UUID drone, long seen) {
        Found found = store.find(drone).orElseThrow(() -> Refusal.notFound("This drone"));
        if (!found.own())
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING, "Only the owner of this drone can do that.");
        held.hold(drone);
        long now = store.version(drone);
        if (now != seen) throw Refusal.versionChanged(now);
        return store.find(drone).orElseThrow(() -> Refusal.notFound("This drone"));
    }
}
