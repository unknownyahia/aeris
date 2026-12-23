package aeris.parts.api;

import java.util.List;
import java.util.UUID;

/** Registers a part and changes what is known about it. The answer is only its id: the pages put the rest together. */
public interface PartRegistry {
    record NewNumber(NumberScheme scheme, String value, boolean disputed, String note) {}

    /** @param code empty: AERIS takes the next free one */
    record NewPart(
            UUID typeId,
            String code,
            List<NewNumber> identifiers,
            String noNumberReason,
            BatteryUnit battery) {}

    /** What is empty here stays as it is. `battery` replaces all facts of the battery at once. */
    record PartChange(String code, BatteryUnit battery) {}

    UUID register(NewPart part);

    void change(UUID part, long seen, PartChange change);
}
