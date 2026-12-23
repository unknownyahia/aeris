package aeris.parts.application;

import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.parts.api.ElectronicsChange;
import aeris.parts.api.Identifier;
import aeris.parts.api.NumberScheme;
import aeris.parts.api.NumberStatus;
import aeris.parts.api.PartNumbers;
import aeris.parts.api.PartRegistry.NewNumber;
import aeris.parts.domain.PartCheck;
import aeris.parts.internal.PartStore;
import aeris.parts.internal.PartStore.CyclesSeen;
import aeris.parts.internal.PartStore.Earlier;
import aeris.parts.internal.PartStore.Found;
import aeris.parts.internal.PartStore.Number;
import aeris.shared.Days;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import aeris.shared.UuidV7;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Numbers that are worn, replaced, typed wrong or used twice, and electronics that count from zero again. */
@Service
public class NumberService {
    private static final Duration CLOCK_ERROR = Duration.ofSeconds(2);
    private static final DateTimeFormatter DAY =
            DateTimeFormatter.ofPattern("d MMMM uuuu", Locale.ENGLISH);

    /**
     * @param replaces the number that ends with this one
     * @param endsAs what is said about that number: REPLACED or WRONG
     */
    public record AddedNumber(
            NumberScheme scheme,
            String value,
            boolean disputed,
            String note,
            UUID replaces,
            NumberStatus endsAs) {
        private NewNumber number() {
            return new NewNumber(scheme, value, disputed, note);
        }
    }

    /** @param number empty when the new electronics carry none, or nobody has read it */
    public record NewElectronics(
            Instant changedAt, Integer oldCycles, String note, UUID replaces, NewNumber number) {}

    private final Access access;
    private final Once once;
    private final PartStore store;
    private final PartNumbers numbers;
    private final PartDoor door;

    NumberService(Access access, Once once, PartStore store, PartNumbers numbers, PartDoor door) {
        this.access = access;
        this.once = once;
        this.store = store;
        this.numbers = numbers;
        this.door = door;
    }

    @Transactional
    public Identifier add(UUID partId, String key, AddedNumber input) {
        access.require(Permission.ASSET_ADD);
        return once.answer(
                "add number",
                key,
                List.of(partId, input),
                Identifier.class,
                () -> {
                    Found part = door.inHand(partId);
                    List<Mistake> mistakes = new ArrayList<>(PartCheck.number(input.number(), ""));
                    if (input.replaces() != null && (input.note() == null))
                        mistakes.add(
                                new Mistake(
                                        "note",
                                        ErrorCode.VALUE_MISSING,
                                        "Say why the old number does not count any more."));
                    Number old = input.replaces() == null ? null : ending(part, input.replaces());
                    mistakes.addAll(free(part, input.number(), old, ""));
                    if (!mistakes.isEmpty()) throw Refusal.of(mistakes);
                    if (old != null) store.change(old.id(), input.endsAs(), input.note());
                    UUID id =
                            insert(
                                    part,
                                    input.number(),
                                    old == null || input.disputed() ? input.note() : null);
                    store.touch(partId);
                    return one(partId, id);
                });
    }

    @Transactional
    public Identifier change(UUID partId, UUID numberId, NumberStatus status, String note) {
        access.require(Permission.ASSET_ADD);
        Found part = door.inHand(partId);
        Number number = ending(part, numberId);
        if (number.status() == status)
            throw Refusal.of(ErrorCode.BAD_REQUEST, "status", "That is what AERIS says already.");
        if (status == NumberStatus.ACTIVE) {
            List<Mistake> mistakes =
                    free(
                            part,
                            new NewNumber(
                                    NumberScheme.valueOf(number.scheme()),
                                    number.value(),
                                    false,
                                    null),
                            number,
                            "status");
            if (!mistakes.isEmpty()) throw Refusal.of(mistakes);
        }
        store.change(numberId, status, note);
        store.touch(partId);
        return one(partId, numberId);
    }

    /** The battery stays the same battery. Only its counter starts again. */
    @Transactional
    public ElectronicsChange replaceElectronics(UUID partId, String key, NewElectronics input) {
        access.require(Permission.ASSET_ADD);
        return once.answer(
                "replace electronics",
                key,
                List.of(partId, input),
                ElectronicsChange.class,
                () -> {
                    Found part = door.inHand(partId);
                    if (!PartCheck.BATTERY.equals(part.category()))
                        throw Refusal.of(
                                ErrorCode.WRONG_PART_CATEGORY,
                                "Only a battery has electronics that count cycles.");
                    Earlier last = store.lastElectronics(partId).orElse(null);
                    CyclesSeen seen = store.cyclesSeen(partId, input.changedAt());
                    int before = last == null ? 0 : last.cycles();
                    int cycles =
                            input.oldCycles() != null
                                    ? before + input.oldCycles()
                                    : seen.before() == null ? before : seen.before();
                    List<Mistake> mistakes = moment(input.changedAt(), last, seen);
                    if (input.oldCycles() != null
                            && seen.before() != null
                            && cycles < seen.before())
                        mistakes.add(
                                new Mistake(
                                        "oldCycles",
                                        ErrorCode.OUT_OF_RANGE,
                                        "A test has seen %d cycles before that day, so it cannot be %d. Check the number."
                                                .formatted(seen.before(), cycles)));
                    Number old = input.replaces() == null ? null : ending(part, input.replaces());
                    if (input.number() != null) {
                        mistakes.addAll(PartCheck.number(input.number(), "newNumber."));
                        mistakes.addAll(free(part, input.number(), old, "newNumber."));
                    }
                    if (!mistakes.isEmpty()) throw Refusal.of(mistakes);
                    if (old != null)
                        store.change(
                                old.id(),
                                NumberStatus.REPLACED,
                                input.note() == null ? "New electronics" : input.note());
                    if (input.number() != null) insert(part, input.number(), null);
                    UUID id = UuidV7.generate();
                    store.insertElectronics(
                            id,
                            partId,
                            input.changedAt(),
                            cycles,
                            input.oldCycles() != null,
                            input.note(),
                            access.organisation(),
                            access.person());
                    store.touch(partId);
                    return numbers.electronics(partId).stream()
                            .filter(c -> c.id().equals(id))
                            .findFirst()
                            .orElseThrow();
                });
    }

    private List<Mistake> moment(Instant at, Earlier last, CyclesSeen seen) {
        List<Mistake> found = new ArrayList<>();
        if (at.isAfter(store.now().plus(CLOCK_ERROR)))
            found.add(
                    new Mistake(
                            "changedAt", ErrorCode.OUT_OF_RANGE, "This time lies in the future."));
        else if (last != null && !at.isAfter(last.at()))
            found.add(
                    new Mistake(
                            "changedAt",
                            ErrorCode.OUT_OF_RANGE,
                            "The electronics were replaced on %s already. Take a later time."
                                    .formatted(day(last.at()))));
        else if (seen.after() != null)
            // Its number would be wrong now, and a test is never changed behind somebody's back.
            found.add(
                    new Mistake(
                            "changedAt",
                            ErrorCode.OUT_OF_RANGE,
                            "A later test of %s has a number of cycles already. Take a time after it, or correct that test first."
                                    .formatted(day(seen.after()))));
        return found;
    }

    /** A number of this part that has not ended yet. */
    private Number ending(Found part, UUID numberId) {
        Number number =
                store.number(part.id(), numberId)
                        .orElseThrow(() -> Refusal.notFound("This number"));
        if (!number.status().counts())
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST,
                    "This number has ended. If it counts again, record it again.");
        return number;
    }

    /** `ends` is the number that this one takes the place of. */
    private List<Mistake> free(Found part, NewNumber number, Number ends, String at) {
        List<Mistake> found = new ArrayList<>();
        String field = at.equals("status") ? at : at + "value";
        if (!number.disputed())
            door.taken(part.typeId(), number.value(), part.id(), field).ifPresent(found::add);
        if (number.scheme() != NumberScheme.OTHER)
            store.counting(part.id(), number.scheme())
                    .filter(a -> ends == null || !a.id().equals(ends.id()))
                    .ifPresent(a ->
                            found.add(
                                    new Mistake(
                                            at.equals("status") ? at : at + "scheme",
                                            ErrorCode.ALREADY_EXISTS,
                                            "%s has the number %s of this kind. Say that the new one takes its place, or end it first."
                                                    .formatted(part.code(), a.value()))));
        return found;
    }

    private UUID insert(Found part, NewNumber number, String note) {
        UUID id = UuidV7.generate();
        store.insertNumber(
                id,
                part,
                number.scheme(),
                number.value(),
                number.disputed() ? NumberStatus.DISPUTED : NumberStatus.ACTIVE,
                note,
                access.person(),
                null);
        return id;
    }

    private Identifier one(UUID part, UUID id) {
        return numbers.of(part).stream().filter(n -> n.id().equals(id)).findFirst().orElseThrow();
    }

    private static String day(Instant at) {
        return DAY.format(Days.of(at));
    }
}
