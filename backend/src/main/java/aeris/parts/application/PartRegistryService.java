package aeris.parts.application;

import aeris.identity.api.Access;
import aeris.identity.api.Permission;
import aeris.parts.api.NumberStatus;
import aeris.parts.api.PartRegistry;
import aeris.parts.domain.LabelToken;
import aeris.parts.domain.PartCheck;
import aeris.parts.internal.LabelStore;
import aeris.parts.internal.PartStore;
import aeris.parts.internal.PartStore.Found;
import aeris.shared.Days;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import aeris.shared.UuidV7;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Which battery is this? No part comes in without a number, or without the reason why it has none. */
@Service
class PartRegistryService implements PartRegistry {
    private final Access access;
    private final PartStore store;
    private final PartDoor door;
    private final LabelStore labels;

    PartRegistryService(Access access, PartStore store, PartDoor door, LabelStore labels) {
        this.access = access;
        this.store = store;
        this.door = door;
        this.labels = labels;
    }

    @Override
    @Transactional
    public UUID register(NewPart part) {
        access.require(Permission.ASSET_ADD);
        String category =
                store.category(part.typeId())
                        .orElseThrow(() ->
                                Refusal.of(
                                        ErrorCode.NOT_FOUND,
                                        "typeId",
                                        "This model does not exist, or not in your organisation."));
        Instant now = store.now();
        List<Mistake> mistakes = new ArrayList<>(PartCheck.mistakes(part, category, Days.of(now)));
        if (part.code() != null && store.codeIsTaken(upper(part.code()), null))
            mistakes.add(codeTaken());
        for (int i = 0; i < part.identifiers().size(); i++) {
            NewNumber number = part.identifiers().get(i);
            if (!number.disputed())
                door.taken(part.typeId(), number.value(), null, "identifiers." + i + ".value")
                        .ifPresent(mistakes::add);
        }
        if (!mistakes.isEmpty()) throw Refusal.of(mistakes);

        UUID id = UuidV7.generate();
        String code =
                part.code() == null ? store.nextCode(shortWord(category)) : upper(part.code());
        store.insert(id, part.typeId(), code, part.noNumberReason(), now);
        Found found = door.visible(id);
        for (NewNumber number : part.identifiers())
            store.insertNumber(
                    UuidV7.generate(),
                    found,
                    number.scheme(),
                    number.value(),
                    number.disputed() ? NumberStatus.DISPUTED : NumberStatus.ACTIVE,
                    number.note(),
                    access.person(),
                    now);
        if (part.battery() != null) store.saveFacts(id, part.battery(), access.person(), now);
        labels.insert(LabelToken.generate(), id, access.person(), now);
        return id;
    }

    @Override
    @Transactional
    public void change(UUID part, long seen, PartChange change) {
        access.require(Permission.ASSET_ADD);
        Found found = door.inHand(part, seen);
        Instant now = store.now();
        List<Mistake> mistakes = new ArrayList<>();
        String code = change.code() == null ? found.code() : upper(change.code());
        if (!code.equals(found.code()) && store.codeIsTaken(code, part)) mistakes.add(codeTaken());
        if (change.battery() != null)
            mistakes.addAll(PartCheck.facts(change.battery(), found.category(), Days.of(now)));
        if (!mistakes.isEmpty()) throw Refusal.of(mistakes);
        if (!code.equals(found.code())) store.rename(part, code);
        if (change.battery() != null) store.saveFacts(part, change.battery(), access.person(), now);
        store.touch(part);
    }

    private static Mistake codeTaken() {
        return new Mistake(
                "code",
                ErrorCode.ALREADY_EXISTS,
                "Your organisation has a part with this code already.");
    }

    private static String upper(String code) {
        return code.strip().toUpperCase(Locale.ROOT);
    }

    /** BAT for batteries, MOT for motors: the first letters of the kind of part. */
    private static String shortWord(String category) {
        String letters = category.replaceAll("[^A-Z0-9]", "");
        return letters.substring(0, Math.min(3, letters.length()));
    }
}
