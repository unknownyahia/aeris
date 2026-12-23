package aeris.parts.application;

import aeris.parts.api.PartNumbers;
import aeris.parts.api.PartNumbers.Match;
import aeris.parts.internal.PartStore;
import aeris.parts.internal.PartStore.Found;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Component;

/** The questions that every change of a part asks first: may I, and is this number free? */
@Component
class PartDoor {
    private final PartStore store;
    private final PartNumbers numbers;

    PartDoor(PartStore store, PartNumbers numbers) {
        this.store = store;
        this.numbers = numbers;
    }

    Found visible(UUID part) {
        return store.find(part).orElseThrow(() -> Refusal.notFound("This part"));
    }

    /** The part, held until the end of the transaction. A guest may add tests, but not say what the battery is. */
    Found inHand(UUID part) {
        Found found = visible(part);
        if (!found.inHand())
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING,
                    "Your organisation may see this part. Only its owner and whoever has it in hand can change it.");
        store.lock(part);
        return found;
    }

    Found inHand(UUID part, long seen) {
        Found found = inHand(part);
        long now = store.lock(part);
        if (now != seen) throw Refusal.versionChanged(now);
        return found;
    }

    Found own(UUID part) {
        Found found = visible(part);
        if (!found.own())
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING, "Only the owner of this part can do that.");
        return found;
    }

    /** Says who carries this number already, if anybody does. `itself` is the part that gets the number. */
    Optional<Mistake> taken(UUID type, String value, UUID itself, String field) {
        List<Match> same =
                numbers.matches(type, value).stream()
                        .filter(Match::same)
                        .filter(m -> m.part() == null || m.status().counts())
                        .filter(m -> itself == null || !itself.equals(m.part()))
                        .toList();
        if (same.isEmpty()) return Optional.empty();
        Match first = same.getFirst();
        return Optional.of(
                new Mistake(
                        field,
                        ErrorCode.NUMBER_ALREADY_USED,
                        first.part() != null
                                ? "%s carries this number already. Look at both plates: it is the same part, or two parts carry the same number."
                                        .formatted(first.code())
                                : "Another organisation has a part of this model with this number. If you bought it, ask the seller to hand it over in AERIS: then its history comes along."));
    }
}
