package aeris.shared;

import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.stereotype.Component;

/** At most so many requests of one person in a minute. The minute begins with the first request. */
@Component
public class RequestLimit {
    public static final int MOST = 300;

    /** Whoever steers a drone moves the sticks all the time. Fifteen orders a second are more than anybody can give. */
    public static final int ORDERS = 900;

    private static final long MINUTE = 60_000;

    /** More people than this at the same time are not remembered. Whoever began first is forgotten first. */
    private static final int ROOM = 10_000;

    private static final class Minute {
        final long until;
        int used;

        Minute(long until) {
            this.until = until;
        }
    }

    private final Clock clock;
    private final Map<String, Minute> open =
            new LinkedHashMap<>() {
                @Override
                protected boolean removeEldestEntry(Map.Entry<String, Minute> oldest) {
                    return size() > ROOM;
                }
            };

    public RequestLimit(Clock clock) {
        this.clock = clock;
    }

    /** Counts one request. Gives back how many seconds to wait, and 0 when nobody has to. */
    public synchronized long take(String who, int most) {
        long now = clock.millis();
        Minute minute = open.get(who);
        if (minute == null || minute.until <= now) {
            open.remove(who);
            minute = new Minute(now + MINUTE);
            open.put(who, minute);
        }
        return ++minute.used <= most ? 0 : Math.ceilDiv(minute.until - now, 1000L);
    }
}
