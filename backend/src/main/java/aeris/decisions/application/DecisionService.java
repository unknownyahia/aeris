package aeris.decisions.application;

import aeris.assessment.api.Health;
import aeris.assessment.api.Standings;
import aeris.decisions.api.Decision;
import aeris.decisions.api.Decisions;
import aeris.decisions.api.NewDecision;
import aeris.decisions.api.Opinion;
import aeris.decisions.api.OtherRoute;
import aeris.decisions.api.Outcome;
import aeris.decisions.api.Outcome.Money;
import aeris.decisions.api.Route;
import aeris.decisions.internal.DecisionStore;
import aeris.decisions.internal.DecisionStore.Known;
import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.parts.api.Parts;
import aeris.shared.ErrorCode;
import aeris.shared.Page;
import aeris.shared.Refusal;
import aeris.shared.UuidV7;
import java.time.Instant;
import java.util.Arrays;
import java.util.Collection;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** A person decides, and AERIS remembers: what, why, why not something else, and what was known on that day. */
@Service
public class DecisionService implements Decisions {
    private final Access access;
    private final Once once;
    private final DecisionStore store;
    private final Parts parts;
    private final Standings standings;
    private final ToDos toDos;

    DecisionService(
            Access access,
            Once once,
            DecisionStore store,
            Parts parts,
            Standings standings,
            ToDos toDos) {
        this.access = access;
        this.once = once;
        this.parts = parts;
        this.store = store;
        this.standings = standings;
        this.toDos = toDos;
    }

    @Transactional
    public Decision decide(UUID partId, String key, NewDecision asked) {
        access.require(Permission.DECIDE);
        return once.answer(
                "decide", key, List.of(partId, asked), Decision.class, () -> write(partId, asked));
    }

    private Decision write(UUID partId, NewDecision asked) {
        // Whoever decides about this part at the same moment waits here, and then sees this
        // decision.
        var part = store.lock(partId).orElseThrow(() -> Refusal.notFound("This battery"));
        if (!part.ours())
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING,
                    "Only the owner of a battery decides what happens to it. You can add a remark.");
        if (part.retired())
            throw Refusal.of(
                    ErrorCode.PART_NOT_AVAILABLE, "Somebody has taken this battery out of use.");
        Health health = standings.of(partId).health();
        UUID newest = health == null ? null : health.assessmentId();
        if (!Objects.equals(newest, asked.assessmentId()))
            throw Refusal.of(
                    ErrorCode.VERSION_CHANGED,
                    "There is a newer result than the one on your page. Look at it, then decide.");
        UUID id = UuidV7.generate();
        store.insert(
                id,
                partId,
                asked.route(),
                asked.reason().strip(),
                newest,
                store.current(partId).orElse(null),
                others(asked),
                new Known(part.named(), health, standings.findings(partId, health)));
        toDos.look(List.of(partId));
        return get(id);
    }

    private static List<OtherRoute> others(NewDecision asked) {
        Set<Route> named = EnumSet.of(asked.route());
        for (NewDecision.Other other : asked.others())
            if (!named.add(other.route()))
                throw Refusal.of(
                        ErrorCode.BAD_REQUEST,
                        "others",
                        "Name every other possibility once, and not the one that you chose.");
        return asked.others().stream()
                .map(o -> new OtherRoute(o.route(), o.whyNot().strip()))
                .toList();
    }

    @Transactional
    public Outcome record(UUID decision, String key, Outcome.How how, String note, Money saved) {
        access.require(Permission.DECIDE);
        return once.answer(
                "record outcome",
                key,
                Arrays.asList(decision, how, note, saved),
                Outcome.class,
                () -> {
                    Decision about = own(decision);
                    UUID id = UuidV7.generate();
                    store.insert(id, decision, how, note, saved);
                    toDos.look(List.of(about.part().id()));
                    return get(decision).outcomes().stream()
                            .filter(o -> o.id().equals(id))
                            .findFirst()
                            .orElseThrow();
                });
    }

    /** Everybody who works with the batteries may see it differently. Whoever only looks at the books does not. */
    @Transactional
    public Opinion disagree(UUID decision, String key, String opinion, Route route) {
        access.require(Permission.EVIDENCE_ADD);
        return once.answer(
                "write opinion",
                key,
                Arrays.asList(decision, opinion, route),
                Opinion.class,
                () -> {
                    Decision about = own(decision);
                    if (about.route() == route)
                        throw Refusal.of(
                                ErrorCode.BAD_REQUEST,
                                "route",
                                "That is what was decided. Choose something else, or nothing.");
                    UUID id = UuidV7.generate();
                    store.insert(id, about, opinion.strip(), route);
                    return get(decision).opinions().stream()
                            .filter(o -> o.id().equals(id))
                            .findFirst()
                            .orElseThrow();
                });
    }

    private Decision own(UUID id) {
        Decision decision = get(id);
        if (!decision.organisation().id().equals(access.organisation()))
            throw Refusal.notFound("This decision");
        return decision;
    }

    @Transactional(readOnly = true)
    public Decision get(UUID id) {
        access.require(Permission.READ);
        return store.with(List.of(id)).values().stream()
                .findFirst()
                .orElseThrow(() -> Refusal.notFound("This decision"));
    }

    @Transactional(readOnly = true)
    public Page<Decision> all(Integer year, Route route, int limit, String cursor) {
        access.require(Permission.READ);
        List<String> after = Page.after(cursor, 2);
        return Page.of(
                store.all(
                        year,
                        route,
                        after == null ? null : Instant.parse(after.get(0)),
                        after == null ? null : UUID.fromString(after.get(1)),
                        limit + 1),
                limit,
                d -> List.of(d.decidedAt(), d.id()));
    }

    /** How earlier decisions about batteries like this one turned out. The newest first. */
    @Transactional(readOnly = true)
    public List<Decision> alike(UUID part) {
        access.require(Permission.READ);
        parts.get(part);
        Health health = standings.of(part).health();
        if (health == null || health.status() != Health.Status.VALID) return List.of();
        return store.alike(part, health.retentionPercent());
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Optional<Decision> latest(UUID part) {
        return Optional.ofNullable(latest(List.of(part)).get(part));
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<UUID, Decision> latest(Collection<UUID> parts) {
        Map<UUID, UUID> current = store.current(parts);
        Map<UUID, Decision> found = store.with(current.values());
        Map<UUID, Decision> byPart = new HashMap<>();
        current.forEach((part, id) -> byPart.put(part, found.get(id)));
        return byPart;
    }

    @Override
    @Transactional(propagation = Propagation.MANDATORY)
    public Map<UUID, Decision> with(Collection<UUID> ids) {
        return store.with(ids);
    }

    @Override
    @Transactional(readOnly = true)
    public List<Decision> about(UUID part) {
        access.require(Permission.READ);
        parts.get(part);
        return store.about(part);
    }
}
