package aeris.decisions.domain;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

/**
 * Finds the same slip that happens again and again. The question is always what let it happen, and never who. So three
 * corrections of one device count, whoever typed, and a person only when the slips happened with that person alone.
 */
public final class Slips {
    /** So many corrections for the same reason are no accident any more. */
    public static final int TOO_MANY = 3;

    /** The days in which they count together. */
    public static final int DAYS = 90;

    /** One test that was wrong: with which device, by whom, and the reason that stands next to the correction. */
    public record Slip(UUID test, UUID source, UUID person, String reason, Instant correctedAt) {}

    /** The device, the person, or both. An empty one means that it happened with several. */
    public record With(UUID source, UUID person) {
        boolean fits(Slip slip) {
            return (source == null || source.equals(slip.source()))
                    && (person == null || person.equals(slip.person()));
        }
    }

    /** What somebody has said about it already. Without `answeredAt` nobody has. */
    public record Lesson(UUID id, With with, String reason, Instant answeredAt, boolean cameBack) {}

    /** @param earlier the lesson after which it should not have happened again */
    public record Found(With with, String reason, Instant since, UUID earlier) {}

    private Slips() {}

    /** @param slips the corrections of the last 90 days */
    public static List<Found> of(List<Slip> slips, List<Lesson> lessons) {
        List<Found> found = new ArrayList<>();
        // Somebody has changed something, so already the next one is worth a question.
        for (Lesson lesson : lessons)
            if (lesson.answeredAt() != null && !lesson.cameBack())
                since(slips, lesson.with(), lesson.reason(), lesson.answeredAt())
                        .ifPresent(first ->
                                found.add(
                                        new Found(
                                                lesson.with(),
                                                lesson.reason(),
                                                first,
                                                lesson.id())));
        for (Slip slip : slips) {
            With with = with(slips, slip);
            if (with == null
                    || found.stream().anyMatch(f -> same(f.with(), f.reason(), with, slip))
                    || lessons.stream().anyMatch(l -> same(l.with(), l.reason(), with, slip)))
                continue;
            found.add(
                    new Found(
                            with,
                            slip.reason(),
                            since(slips, with, slip.reason(), Instant.MIN).orElseThrow(),
                            null));
        }
        return found;
    }

    public static boolean belongs(Slip slip, With with, String reason) {
        return with.fits(slip) && alike(slip.reason(), reason);
    }

    /** With whom or what this slip happened too often, as exactly as possible. */
    private static With with(List<Slip> slips, Slip slip) {
        List<With> ways = new ArrayList<>();
        if (slip.person() != null) ways.add(new With(slip.source(), slip.person()));
        ways.add(new With(slip.source(), null));
        if (slip.person() != null) ways.add(new With(null, slip.person()));
        return ways.stream()
                .filter(w ->
                        slips.stream().filter(s -> belongs(s, w, slip.reason())).count()
                                >= TOO_MANY)
                .findFirst()
                .orElse(null);
    }

    private static Optional<Instant> since(
            List<Slip> slips, With with, String reason, Instant after) {
        return slips.stream()
                .filter(s -> belongs(s, with, reason) && s.correctedAt().isAfter(after))
                .map(Slip::correctedAt)
                .min(Comparator.naturalOrder());
    }

    /** The same device or the same person, and the same reason: that is one question, and not two. */
    private static boolean same(With a, String reason, With b, Slip slip) {
        boolean oneThing =
                (a.source() != null && Objects.equals(a.source(), b.source()))
                        || (a.person() != null && Objects.equals(a.person(), b.person()));
        return oneThing && alike(reason, slip.reason());
    }

    /** People write "Decimal point was wrong." and "decimal point was wrong". */
    public static boolean alike(String a, String b) {
        return plain(a).equals(plain(b));
    }

    private static String plain(String reason) {
        return reason.strip()
                .replaceAll("[.!\\s]+$", "")
                .replaceAll("\\s+", " ")
                .toLowerCase(Locale.ROOT);
    }
}
