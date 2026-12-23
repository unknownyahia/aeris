package aeris.shared;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;

/** AERIS counts days as people in Qatar do, wherever the server stands. The website uses the same rule. */
public final class Days {
    public static final ZoneId ZONE = ZoneId.of("Asia/Qatar");

    private Days() {}

    public static LocalDate of(Instant moment) {
        return LocalDate.ofInstant(moment, ZONE);
    }
}
