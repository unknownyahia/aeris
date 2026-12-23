package aeris.views.application;

import aeris.drones.api.DroneRegister;
import aeris.drones.api.DroneRegister.Names;
import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.views.application.DroneViews.Drone;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Changes of a drone that are answered with the whole drone. The module lifecycle makes them, this only reads. */
@Service
public class DroneAnswers {
    private record New(UUID model, UUID fleet, Names names) {}

    private record Many(UUID model, UUID fleet, List<Names> drones) {}

    public record Added(int added) {}

    private final Access access;
    private final Once once;
    private final DroneRegister register;
    private final DroneViews views;

    DroneAnswers(Access access, Once once, DroneRegister register, DroneViews views) {
        this.access = access;
        this.once = once;
        this.register = register;
        this.views = views;
    }

    @Transactional
    public Drone add(String key, UUID model, UUID fleet, Names names) {
        access.require(Permission.ASSET_ADD);
        return once.answer(
                "add drone",
                key,
                new New(model, fleet, names),
                Drone.class,
                () -> views.drone(register.register(model, fleet, names)));
    }

    @Transactional
    public Added addMany(String key, UUID model, UUID fleet, List<Names> drones) {
        access.require(Permission.ASSET_ADD);
        return once.answer(
                "add drones",
                key,
                new Many(model, fleet, drones),
                Added.class,
                () -> new Added(register.registerAll(model, fleet, drones)));
    }

    @Transactional
    public Drone rename(UUID id, long seen, Names names, String reason) {
        register.rename(id, seen, names, reason);
        return views.drone(id);
    }

    @Transactional
    public Drone move(UUID id, long seen, UUID fleet) {
        register.move(id, seen, fleet);
        return views.drone(id);
    }

    @Transactional
    public Drone use(UUID id, long seen, boolean inUse, boolean takeOut, String reason) {
        register.use(id, seen, inUse, takeOut, reason);
        return views.drone(id);
    }
}
