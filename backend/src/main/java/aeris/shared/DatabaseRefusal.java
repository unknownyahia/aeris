package aeris.shared;

import java.sql.SQLException;
import java.util.Optional;

/**
 * The database checks the most important rules itself. When it says no, this finds the reason for the caller.
 * Services check first and give better answers. This is the net below them, for example when two people act at once.
 */
public final class DatabaseRefusal {
    private DatabaseRefusal() {}

    public static Optional<Refusal> in(Throwable problem) {
        for (Throwable cause = problem; cause != null; cause = cause.getCause())
            if (cause instanceof SQLException sql && sql.getSQLState() != null)
                return Optional.ofNullable(translate(sql, text(sql)));
        return Optional.empty();
    }

    private static boolean constraint(SQLException sql, String name) {
        return String.valueOf(sql.getMessage()).contains(name);
    }

    private static Refusal translate(SQLException sql, String text) {
        return switch (sql.getSQLState()) {
            case "42501" ->
                    Refusal.of(
                            ErrorCode.PERMISSION_MISSING,
                            "Your role or your organisation does not allow this.");
            case "23505", "23P01" ->
                    constraint(sql, "uq_part_identifier_active")
                            ? Refusal.of(
                                    ErrorCode.NUMBER_ALREADY_USED,
                                    "Another part of this model got the same number a moment ago. Load the page again.")
                            : Refusal.of(
                                    ErrorCode.ALREADY_EXISTS,
                                    constraint(sql, "uq_drone_")
                                            ? "Your organisation has a drone with this code or this number already. It can be in a fleet that you do not see."
                                            : "This exists already. Load the page again.");
            case "40001", "40P01", "55P03" ->
                    Refusal.of(
                            ErrorCode.VERSION_CHANGED,
                            "Somebody else changed it at the same moment. Try again.");
            case "23514" ->
                    text.contains("at least one owner")
                            ? Refusal.of(
                                    ErrorCode.LAST_OWNER,
                                    "An organisation needs at least one owner. Make someone else an owner first.")
                            : Refusal.of(ErrorCode.OUT_OF_RANGE, text);
            case "23001" -> Refusal.of(ErrorCode.CORRECTION_NOT_ALLOWED, text);
            default -> null;
        };
    }

    /** The first line. Rules of AERIS speak plain English; the rest names tables and is for nobody outside. */
    private static String text(SQLException sql) {
        String line = String.valueOf(sql.getMessage()).lines().findFirst().orElse("");
        String plain = line.replaceFirst("^ERROR: ", "");
        return plain.contains("violates")
                ? "A value does not fit the rules of AERIS."
                : plain + ".";
    }
}
