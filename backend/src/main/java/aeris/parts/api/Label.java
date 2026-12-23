package aeris.parts.api;

import aeris.identity.api.PersonShort;
import java.time.Instant;

/**
 * A sticker on a part.
 *
 * @param url what the code on it holds
 * @param voidedAt since then it opens nothing, because a new one took its place
 * @param voidedBy empty when somebody of another organisation did it
 * @param reason why
 */
public record Label(
        String token,
        String url,
        Instant createdAt,
        Instant voidedAt,
        PersonShort voidedBy,
        String reason) {}
