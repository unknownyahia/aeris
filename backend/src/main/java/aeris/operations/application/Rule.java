package aeris.operations.application;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/** One thing that can go wrong. */
interface Rule {
    /** Nobody can say right now. What was told before stays as it is. */
    final class CannotTell extends RuntimeException {
        CannotTell() {
            super("cannot tell", null, false, false);
        }
    }

    /** A short name that never changes. It is also the headline in docs/operations.md. */
    String name();

    /** How long it has to be wrong before somebody is told. */
    default Duration patience() {
        return Duration.ZERO;
    }

    /** What is wrong right now, in one plain sentence, or nothing. */
    Optional<String> wrong(Instant now);

    /** What the message is about. The same again is told only once; most rules have only one thing to tell. */
    default String about(String detail) {
        return "";
    }
}
