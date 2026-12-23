package aeris.shared.web;

import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.http.ResponseEntity;

/** The version that somebody has seen, so nobody overwrites what another person changed a moment ago. */
public final class Seen {
    private static final Pattern VERSION = Pattern.compile("(?:W/)?\"(\\d{1,18})\"");

    private Seen() {}

    /** From the header If-Match, exactly as an answer gave it in ETag. */
    public static long version(String ifMatch) {
        Matcher version = VERSION.matcher(ifMatch.strip());
        if (!version.matches())
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST,
                    "If-Match",
                    "Send the version exactly as the ETag of the last answer, for example \"7\" with its quotes.");
        return Long.parseLong(version.group(1));
    }

    public static <T> ResponseEntity<T> with(
            ResponseEntity.BodyBuilder answer, long version, T body) {
        return answer.eTag("\"" + version + "\"").body(body);
    }
}
