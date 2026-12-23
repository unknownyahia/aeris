package aeris.drones.application;

import aeris.drones.api.DroneModel;
import aeris.drones.api.DroneModel.Place;
import aeris.drones.api.DroneModel.Whose;
import aeris.drones.internal.DroneModelStore;
import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.UuidV7;
import java.util.Iterator;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Kinds of drones: what the maker calls them, and how many batteries and motors go into one. */
@Service
public class DroneModelService {
    public record NewModel(String maker, String name, int batteries, int motors) {}

    private final Access access;
    private final Once once;
    private final DroneModelStore store;

    DroneModelService(Access access, Once once, DroneModelStore store) {
        this.access = access;
        this.once = once;
        this.store = store;
    }

    @Transactional(readOnly = true)
    public List<DroneModel> models() {
        access.require(Permission.READ);
        return store.list();
    }

    @Transactional
    public DroneModel add(String key, NewModel model) {
        access.require(Permission.SETUP);
        return once.answer(
                "add drone model",
                key,
                model,
                DroneModel.class,
                () -> {
                    refuseTwice(model, null);
                    UUID id = UuidV7.generate();
                    store.insert(
                            id,
                            model.maker(),
                            model.name(),
                            access.organisation(),
                            access.person());
                    store.setPlaces(id, places(model, List.of()));
                    return find(id);
                });
    }

    @Transactional
    public DroneModel change(UUID id, long seen, NewModel model) {
        access.require(Permission.SETUP);
        DroneModel old = find(id);
        if (old.whose() != Whose.YOURS)
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING,
                    old.whose() == Whose.SHARED
                            ? "This model comes with AERIS, and nobody changes it here. Add your own."
                            : "Another organisation entered this model. Add your own.");
        long now = store.lock(id);
        if (now != seen) throw Refusal.versionChanged(now);
        refuseTwice(model, id);
        List<Place> places = places(model, old.places());
        List<String> wanted = places.stream().map(Place::code).toList();
        old.places().stream()
                .filter(place -> place.used() && !wanted.contains(place.code()))
                .findFirst()
                .ifPresent(place -> {
                    throw Refusal.of(
                            ErrorCode.OUT_OF_RANGE,
                            place.category().equals("BATTERY") ? "batteries" : "motors",
                            "A part has been in the place “%s”, so it stays. Its history speaks of it."
                                    .formatted(place.name()));
                });
        store.setPlaces(id, places);
        store.rename(id, model.maker(), model.name());
        return find(id);
    }

    private DroneModel find(UUID id) {
        return store.find(id).orElseThrow(() -> Refusal.notFound("This model"));
    }

    private void refuseTwice(NewModel model, UUID itself) {
        if (store.isTaken(model.maker(), model.name(), itself))
            throw Refusal.of(
                    ErrorCode.ALREADY_EXISTS, "name", "Your organisation has this model already.");
    }

    /**
     * The places that the model has from now on. Those that are there keep their codes, because the history speaks of
     * them, and more come at the end, or go away from there. A single place is called "Battery", and "Battery 1" as soon
     * as there is a second one. A name that somebody thought of stays.
     */
    private static List<Place> places(NewModel model, List<Place> before) {
        return Stream.of(
                        numbered(model.batteries(), "BATTERY", "Battery", before),
                        numbered(model.motors(), "MOTOR", "Motor", before),
                        before.stream()
                                .filter(p -> !List.of("BATTERY", "MOTOR").contains(p.category())))
                .flatMap(places -> places)
                .toList();
    }

    private static Stream<Place> numbered(
            int count, String category, String name, List<Place> before) {
        List<Place> there = before.stream().filter(p -> p.category().equals(category)).toList();
        List<String> taken = before.stream().map(Place::code).toList();
        Iterator<String> free =
                IntStream.iterate(there.size() + 1, n -> n + 1)
                        .mapToObj(n -> category + "_" + n)
                        .filter(code -> !taken.contains(code))
                        .iterator();
        return IntStream.rangeClosed(1, count)
                .mapToObj(n -> {
                    String plain = count == 1 ? name : name + " " + n;
                    if (n > there.size()) return new Place(free.next(), plain, category, false);
                    Place old = there.get(n - 1);
                    boolean ours = old.name().matches(name + "( \\d+)?");
                    return new Place(old.code(), ours ? plain : old.name(), category, old.used());
                });
    }
}
