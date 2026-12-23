package aeris.parts.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * A number of a part, also one that no longer counts.
 *
 * @param scheme a {@link NumberScheme}, or OWN_CODE for a former code of the part
 * @param alsoOn own parts with the same number, only when it is used twice
 * @param alsoElsewhere another organisation has a part with this number too
 */
public record Identifier(
        UUID id,
        String scheme,
        String value,
        NumberStatus status,
        String note,
        Instant recordedAt,
        Instant endedAt,
        @JsonInclude(JsonInclude.Include.NON_NULL) List<Other> alsoOn,
        @JsonInclude(JsonInclude.Include.NON_NULL) Boolean alsoElsewhere) {
    public record Other(UUID id, String code) {}

    public Identifier with(List<Other> parts, boolean elsewhere) {
        return new Identifier(
                id, scheme, value, status, note, recordedAt, endedAt, parts, elsewhere);
    }
}
