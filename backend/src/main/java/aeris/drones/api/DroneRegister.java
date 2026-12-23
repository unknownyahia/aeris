package aeris.drones.api;

import java.util.List;
import java.util.UUID;

/** The drones of an organisation: how they come in, and what changes about the drone itself. Parts: `PlaceService`. */
public interface DroneRegister {
    /** What stands on a drone: the own code and the serial number on the plate. */
    record Names(String code, String serialNumber) {}

    /** Gives back the number of the new drone. Without a fleet, it belongs to none. */
    UUID register(UUID model, UUID fleet, Names names);

    /** All of them or none. A mistake names the line, for example `drones.3.code`. */
    int registerAll(UUID model, UUID fleet, List<Names> drones);

    /** Another code, or a serial number that was typed wrong. What is empty stays as it is. */
    void rename(UUID drone, long seen, Names names, String reason);

    void move(UUID drone, long seen, UUID fleet);

    /** Out of use for good, or back because that was a mistake. With `takeOut`, what is still in it goes to the shelf. */
    void use(UUID drone, long seen, boolean inUse, boolean takeOut, String reason);
}
