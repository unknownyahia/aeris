package aeris.drones.api;

import java.util.List;
import java.util.UUID;

/** A kind of drone. `maker` is empty for one that nobody has named, and `drones` counts those of the own organisation. */
public record DroneModel(
        UUID id,
        String maker,
        String name,
        List<Place> places,
        int drones,
        Whose whose,
        long version) {
    /** A place for a battery or a motor. When a part has been in it, it stays: the history speaks of it. */
    public record Place(String code, String name, String category, boolean used) {}

    public enum Whose {
        YOURS,
        SHARED,
        OTHER
    }
}
