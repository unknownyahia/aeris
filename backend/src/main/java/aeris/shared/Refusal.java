package aeris.shared;

import java.util.List;

/** AERIS says no, with a reason that a program and a person can both understand. */
public final class Refusal extends RuntimeException {
    /** One wrong input among several. */
    public record Mistake(String field, ErrorCode code, String detail) {}

    private final ErrorCode code;
    private final String field;
    private final Long currentVersion;
    private final List<Mistake> mistakes;

    private Refusal(
            ErrorCode code,
            String detail,
            String field,
            Long currentVersion,
            List<Mistake> mistakes) {
        super(detail, null, false, false); // expected, so no costly stack trace
        this.code = code;
        this.field = field;
        this.currentVersion = currentVersion;
        this.mistakes = mistakes;
    }

    /** `detail` is one or two plain sentences: what is wrong, and what to do. */
    public static Refusal of(ErrorCode code, String detail) {
        return new Refusal(code, detail, null, null, List.of());
    }

    public static Refusal of(ErrorCode code, String field, String detail) {
        return new Refusal(code, detail, field, null, List.of());
    }

    /** All mistakes at once, so nobody has to press the button once per mistake. */
    public static Refusal of(List<Mistake> mistakes) {
        Mistake first = mistakes.getFirst();
        return new Refusal(first.code(), first.detail(), first.field(), null, mistakes);
    }

    /** For things that are not there, and for things of other organisations. Both look the same on purpose. */
    public static Refusal notFound(String what) {
        return of(ErrorCode.NOT_FOUND, what + " does not exist, or not in your organisation.");
    }

    public static Refusal versionChanged(long current) {
        return new Refusal(
                ErrorCode.VERSION_CHANGED,
                "Somebody else changed it a moment ago. Load it again and repeat your change.",
                null,
                current,
                List.of());
    }

    public ErrorCode code() {
        return code;
    }

    public String field() {
        return field;
    }

    public Long currentVersion() {
        return currentVersion;
    }

    public List<Mistake> mistakes() {
        return mistakes;
    }
}
