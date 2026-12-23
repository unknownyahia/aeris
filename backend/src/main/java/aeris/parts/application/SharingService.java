package aeris.parts.application;

import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.parts.api.AccessGrant;
import aeris.parts.api.AccessGrant.Direction;
import aeris.parts.internal.GrantStore;
import aeris.parts.internal.GrantStore.After;
import aeris.parts.internal.PartStore;
import aeris.parts.internal.PartStore.Found;
import aeris.shared.ErrorCode;
import aeris.shared.Page;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import aeris.shared.UuidV7;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Lets a partner look, hands a part to a shop, or sells it. The database checks the same rules once more (V2, V14). */
@Service
public class SharingService {
    /** Longer than this, somebody forgets that the door is open. */
    private static final Duration LONGEST = Duration.ofDays(366);

    public record NewGrant(
            UUID partner,
            UUID drone,
            UUID part,
            boolean canAddEvidence,
            boolean canChangeParts,
            String purpose,
            Instant until) {}

    /** What to read. Everything that is empty here does not limit the list. */
    public record Question(Direction direction, UUID part, UUID drone) {}

    /** @param newOwner empty: the owner stays, and only the place changes */
    public record Transfer(UUID newOwner, UUID newHolder, String reason) {}

    /** The answer of a step that has nothing to say, kept for a request that comes twice. */
    record Done(boolean done) {}

    private final Access access;
    private final Once once;
    private final GrantStore store;
    private final PartStore parts;
    private final PartDoor door;

    SharingService(Access access, Once once, GrantStore store, PartStore parts, PartDoor door) {
        this.access = access;
        this.once = once;
        this.store = store;
        this.parts = parts;
        this.door = door;
    }

    @Transactional(readOnly = true)
    public Page<AccessGrant> list(Question question, int limit, String cursor) {
        access.require(Permission.READ);
        List<String> after = Page.after(cursor, 3);
        Instant now = parts.now();
        return Page.of(
                store.list(
                        question.direction(),
                        question.part(),
                        question.drone(),
                        after == null
                                ? null
                                : new After(
                                        Boolean.parseBoolean(after.get(0)),
                                        Instant.parse(after.get(1)),
                                        UUID.fromString(after.get(2))),
                        limit + 1),
                limit,
                g -> List.of(g.withdrawnAt() == null && g.until().isAfter(now), g.from(), g.id()));
    }

    @Transactional
    public AccessGrant give(String key, NewGrant input) {
        access.require(Permission.SHARE);
        return once.answer(
                "share",
                key,
                input,
                AccessGrant.class,
                () -> {
                    owns(input);
                    partner(input.partner(), "toOrganisationId");
                    List<Mistake> mistakes = new ArrayList<>();
                    Instant now = parts.now();
                    if (!input.until().isAfter(now))
                        mistakes.add(
                                new Mistake(
                                        "until",
                                        ErrorCode.OUT_OF_RANGE,
                                        "This day is over. Take a later one."));
                    else if (input.until().isAfter(now.plus(LONGEST)))
                        mistakes.add(
                                new Mistake(
                                        "until",
                                        ErrorCode.OUT_OF_RANGE,
                                        "At most one year. You can share it again after that."));
                    if (input.part() != null && input.canChangeParts())
                        mistakes.add(
                                new Mistake(
                                        "canChangeParts",
                                        ErrorCode.BAD_REQUEST,
                                        "This makes sense only for a drone."));
                    if (!mistakes.isEmpty()) throw Refusal.of(mistakes);
                    store.endSame(input.partner(), input.drone(), input.part(), access.person());
                    UUID id = UuidV7.generate();
                    store.insert(
                            id,
                            input.partner(),
                            input.drone(),
                            input.part(),
                            input.canAddEvidence(),
                            input.canChangeParts(),
                            input.purpose(),
                            input.until(),
                            access.organisation(),
                            access.person());
                    return store.get(id);
                });
    }

    private void owns(NewGrant input) {
        if ((input.drone() == null) == (input.part() == null))
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST, "Say which drone or which part, and only one of them.");
        if (input.part() != null) {
            door.own(input.part());
            return;
        }
        Optional<Boolean> own = store.ownsDrone(input.drone());
        if (own.isEmpty()) throw Refusal.notFound("This drone");
        if (!own.get())
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING, "Only the owner of this drone can share it.");
    }

    private void partner(UUID organisation, String field) {
        if (store.partner(organisation).isEmpty())
            throw Refusal.of(
                    ErrorCode.NOT_FOUND,
                    field,
                    "This organisation does not exist in AERIS, or it is your own.");
    }

    @Transactional
    public void withdraw(UUID id) {
        access.require(Permission.SHARE);
        if (!store.end(id, access.person())) throw Refusal.notFound("This permission");
    }

    @Transactional
    public void transfer(UUID partId, String key, long seen, Transfer input) {
        access.require(Permission.TRANSFER);
        once.answer(
                "transfer part",
                key,
                List.of(partId, input),
                Done.class,
                () -> {
                    Found part = door.own(partId);
                    long now = parts.lock(partId);
                    if (now != seen) throw Refusal.versionChanged(now);
                    if (input.newOwner() == null && input.newHolder() == null)
                        throw Refusal.of(
                                ErrorCode.BAD_REQUEST,
                                "Say who gets the part: a new owner, or somebody who has it in hand.");
                    UUID owner = input.newOwner() == null ? part.owner() : input.newOwner();
                    // Whoever buys a part also has it in hand, unless somebody else is named.
                    UUID holder =
                            input.newHolder() != null
                                    ? input.newHolder()
                                    : input.newOwner() != null ? owner : part.holder();
                    if (owner.equals(part.owner()) && holder.equals(part.holder()))
                        throw Refusal.of(ErrorCode.BAD_REQUEST, "The part is there already.");
                    if (!owner.equals(part.owner())) {
                        partner(owner, "newOwnerId");
                        if (part.installed())
                            throw Refusal.of(
                                    ErrorCode.PART_IS_INSTALLED,
                                    "Take %s out of its drone before you sell it."
                                            .formatted(part.code()));
                    }
                    if (!holder.equals(owner) && !holder.equals(access.organisation()))
                        partner(holder, "newHolderId");
                    // The seller does not see the part any more afterwards, so its version moves
                    // first.
                    parts.touch(partId);
                    store.transfer(UuidV7.generate(), partId, owner, holder, input.reason());
                    return new Done(true);
                });
    }
}
