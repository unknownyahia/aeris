package aeris.decisions;

import static org.junit.jupiter.api.Assertions.*;

import aeris.decisions.domain.Slips;
import aeris.decisions.domain.Slips.Found;
import aeris.decisions.domain.Slips.Lesson;
import aeris.decisions.domain.Slips.Slip;
import aeris.decisions.domain.Slips.With;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Three times the same slip is a question, and after an answer already one is. */
class SlipsTest {
    private static final UUID BENCH_1 = UUID.randomUUID();
    private static final UUID BENCH_2 = UUID.randomUUID();
    private static final UUID SAMI = UUID.randomUUID();
    private static final UUID LAYLA = UUID.randomUUID();
    private static final String POINT = "The decimal point was wrong";

    private static Slip slip(int day, UUID source, UUID person, String reason) {
        return new Slip(UUID.randomUUID(), source, person, reason, at(day));
    }

    private static Instant at(int day) {
        return Instant.parse("2026-12-%02dT10:00:00Z".formatted(day));
    }

    @Test
    void threeTimesTheSameWithOneDevice() {
        List<Slip> two = List.of(slip(1, BENCH_1, SAMI, POINT), slip(2, BENCH_1, LAYLA, POINT));
        assertEquals(List.of(), Slips.of(two, List.of()));
        List<Slip> three =
                List.of(
                        two.get(0),
                        two.get(1),
                        slip(3, BENCH_1, SAMI, "the decimal  point was wrong."));
        assertEquals(
                List.of(new Found(new With(BENCH_1, null), POINT, at(1), null)),
                Slips.of(three, List.of()),
                "two people, so it is about the device");
    }

    @Test
    void otherReasonsAndOtherDevicesDoNotAddUp() {
        assertEquals(
                List.of(),
                Slips.of(
                        List.of(
                                slip(1, BENCH_1, SAMI, POINT),
                                slip(2, BENCH_1, SAMI, "It was another battery"),
                                slip(3, BENCH_2, LAYLA, POINT)),
                        List.of()));
    }

    @Test
    void oneQuestionAndNotThree() {
        List<Slip> sameHands =
                List.of(
                        slip(1, BENCH_1, SAMI, POINT),
                        slip(2, BENCH_1, SAMI, POINT),
                        slip(3, BENCH_1, SAMI, POINT));
        assertEquals(
                List.of(new Found(new With(BENCH_1, SAMI), POINT, at(1), null)),
                Slips.of(sameHands, List.of()));
        List<Slip> everywhere =
                List.of(
                        slip(1, BENCH_1, SAMI, POINT),
                        slip(2, BENCH_2, SAMI, POINT),
                        slip(3, UUID.randomUUID(), SAMI, POINT));
        assertEquals(
                List.of(new Found(new With(null, SAMI), POINT, at(1), null)),
                Slips.of(everywhere, List.of()),
                "with every device, so it is about how the person types");
        assertEquals(
                List.of(),
                Slips.of(
                        sameHands,
                        List.of(
                                new Lesson(
                                        UUID.randomUUID(),
                                        new With(BENCH_1, null),
                                        POINT,
                                        null,
                                        false))),
                "somebody has been asked already");
    }

    @Test
    void afterAnAnswerAlreadyOneIsAQuestion() {
        Lesson answered =
                new Lesson(UUID.randomUUID(), new With(BENCH_1, null), POINT, at(10), false);
        List<Slip> before =
                List.of(
                        slip(1, BENCH_1, SAMI, POINT),
                        slip(2, BENCH_1, SAMI, POINT),
                        slip(3, BENCH_1, LAYLA, POINT));
        assertEquals(List.of(), Slips.of(before, List.of(answered)), "that is answered");
        assertEquals(
                List.of(new Found(new With(BENCH_1, null), POINT, at(12), answered.id())),
                Slips.of(
                        List.of(
                                before.get(0),
                                before.get(1),
                                before.get(2),
                                slip(12, BENCH_1, LAYLA, POINT)),
                        List.of(answered)));
        Lesson cameBack =
                new Lesson(answered.id(), answered.with(), POINT, answered.answeredAt(), true);
        Lesson again = new Lesson(UUID.randomUUID(), answered.with(), POINT, null, false);
        assertEquals(
                List.of(),
                Slips.of(List.of(slip(12, BENCH_1, LAYLA, POINT)), List.of(cameBack, again)),
                "and it is asked once");
    }
}
