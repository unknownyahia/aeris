package aeris.flight.application;

import aeris.drones.api.Busy;
import aeris.flight.internal.FlightStore;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** Nobody takes the battery out of a drone that flies, not even out of a simulated one. */
@Component
class InTheAir implements Busy {
    private final FlightStore store;

    InTheAir(FlightStore store) {
        this.store = store;
    }

    @Override
    public Optional<String> now(UUID drone) {
        return store.inTheAir(drone)
                ? Optional.of("It is in the air, in a simulated flight. Let it land first.")
                : Optional.empty();
    }
}
