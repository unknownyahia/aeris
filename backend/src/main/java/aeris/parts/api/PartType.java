package aeris.parts.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.UUID;

/** A model of part. `battery` is there only for batteries whose facts somebody has entered. */
public record PartType(
        UUID id,
        String code,
        String name,
        String category,
        String maker,
        String makerPartNumber,
        int inUse,
        Whose whose,
        int version,
        @JsonInclude(JsonInclude.Include.NON_NULL) BatteryModel battery) {

    /** Only what is yours can be changed. */
    public enum Whose {
        YOURS,
        SHARED,
        OTHER
    }
}
