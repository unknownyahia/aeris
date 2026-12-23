package aeris.parts.application;

import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.parts.api.BatteryModel;
import aeris.parts.api.ModelFacts;
import aeris.parts.api.PartType;
import aeris.parts.api.PartType.Whose;
import aeris.parts.api.RatedCapacityChanged;
import aeris.parts.domain.BatteryModelCheck;
import aeris.parts.internal.PartTypeStore;
import aeris.parts.internal.PartTypeStore.Names;
import aeris.shared.Days;
import aeris.shared.ErrorCode;
import aeris.shared.Page;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import aeris.shared.UuidV7;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Models of parts, and what their makers say about them. */
@Service
public class PartTypeService implements ModelFacts {
    static final String BATTERY = "BATTERY";

    public record NewPartType(
            String code,
            String name,
            String category,
            String maker,
            String makerPartNumber,
            BatteryModel battery) {
        private Names names() {
            return new Names(code, name, maker, makerPartNumber);
        }
    }

    private final Access access;
    private final Once once;
    private final PartTypeStore store;
    private final ApplicationEventPublisher events;

    PartTypeService(
            Access access, Once once, PartTypeStore store, ApplicationEventPublisher events) {
        this.access = access;
        this.once = once;
        this.store = store;
        this.events = events;
    }

    @Transactional(readOnly = true)
    public Page<PartType> types(String category, int limit, String cursor) {
        access.require(Permission.READ);
        List<String> after = Page.after(cursor, 2);
        return Page.of(
                store.list(
                        category,
                        after == null ? null : after.get(0),
                        after == null ? null : UUID.fromString(after.get(1)),
                        limit + 1),
                limit,
                t -> List.of(t.name().toLowerCase(Locale.ROOT), t.id()));
    }

    @Override
    @Transactional(readOnly = true)
    public PartType type(UUID id) {
        access.require(Permission.READ);
        return find(id);
    }

    @Override
    @Transactional(readOnly = true)
    public List<EuField> euFields(UUID type) {
        access.require(Permission.READ);
        return store.euFields(type);
    }

    private PartType find(UUID id) {
        return store.find(id).orElseThrow(() -> Refusal.notFound("This part type"));
    }

    @Transactional
    public PartType add(String key, NewPartType input) {
        access.require(Permission.SETUP);
        return once.answer(
                "add part type",
                key,
                input,
                PartType.class,
                () -> {
                    check(input, null);
                    UUID id = UuidV7.generate();
                    store.insert(
                            id,
                            input.category(),
                            input.names(),
                            access.organisation(),
                            access.person());
                    if (input.battery() != null) store.save(id, input.battery());
                    return find(id);
                });
    }

    /** Saves everything that the form shows. What was there before stays readable in the history of the model. */
    @Transactional
    public PartType change(UUID id, long seen, NewPartType input) {
        access.require(Permission.SETUP);
        PartType old = find(id);
        if (old.whose() != Whose.YOURS)
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING,
                    old.whose() == Whose.SHARED
                            ? "This model comes with AERIS, and nobody changes it here. Make your own copy of it."
                            : "Another organisation entered this model. Make your own copy of it.");
        long now = store.lock(id);
        if (now != seen) throw Refusal.versionChanged(now);
        if (!old.category().equals(input.category()))
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST,
                    "category",
                    "The kind of part cannot change. Add a new model instead.");
        if (old.battery() != null && input.battery() == null)
            throw Refusal.of(
                    ErrorCode.VALUE_MISSING,
                    "battery",
                    "The facts of this battery are missing. Send all of them, also what stays the same.");
        check(input, id);
        if (input.battery() != null) store.save(id, input.battery());
        store.rename(id, input.names());
        if (input.battery() != null
                && (old.battery() == null
                        || old.battery()
                                        .ratedCapacityAh()
                                        .compareTo(input.battery().ratedCapacityAh())
                                != 0)) events.publishEvent(new RatedCapacityChanged(id));
        return find(id);
    }

    private void check(NewPartType input, UUID itself) {
        List<Mistake> mistakes = new ArrayList<>();
        if (store.codeIsTaken(input.code(), itself))
            mistakes.add(
                    new Mistake(
                            "code",
                            ErrorCode.ALREADY_EXISTS,
                            "Your organisation has a model with this name already."));
        if (input.battery() != null) {
            if (!BATTERY.equals(input.category()))
                mistakes.add(
                        new Mistake(
                                "category",
                                ErrorCode.WRONG_PART_CATEGORY,
                                "Only a battery has the facts of a battery."));
            BatteryModelCheck.mistakes(input.battery(), Days.of(Instant.now())).stream()
                    .map(m -> new Mistake("battery." + m.field(), m.code(), m.detail()))
                    .forEach(mistakes::add);
        }
        if (!mistakes.isEmpty()) throw Refusal.of(mistakes);
    }
}
