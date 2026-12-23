package aeris.evidence.application;

import aeris.evidence.api.Basis;
import aeris.evidence.api.Evidence;
import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.NewEvidence;
import aeris.evidence.api.ProtocolName;
import aeris.evidence.api.TestsStored;
import aeris.evidence.api.Warning;
import aeris.evidence.domain.EarlierTests;
import aeris.evidence.domain.EvidenceCheck;
import aeris.evidence.domain.EvidenceCheck.Before;
import aeris.evidence.domain.EvidenceCheck.Context;
import aeris.evidence.domain.Property;
import aeris.evidence.domain.Protocol;
import aeris.evidence.domain.Sender;
import aeris.evidence.domain.Source;
import aeris.evidence.internal.EvidenceContext;
import aeris.evidence.internal.EvidenceStore;
import aeris.evidence.internal.EvidenceStore.Decided;
import aeris.identity.api.Access;
import aeris.parts.api.PartFacts;
import aeris.parts.api.Parts;
import aeris.shared.EvidenceHash;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import aeris.shared.UuidV7;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.IntStream;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/**
 * The only place in AERIS that writes tests, one from a form or ten thousand from a file. It checks everything, stores the
 * tests and tells the other modules. The number of questions to the database does not grow with the number of tests.
 */
@Component
class TestWriter {
    /**
     * A test that is stored once more: put right, or at another battery. A device and a protocol that were in use then
     * may stay, also when they are switched off today.
     *
     * @param mistake why the first one was wrong, or nothing when it only moves
     */
    record Again(Evidence first, String mistake) {
        private Source asThen(Source source) {
            return source == null || !source.id().equals(first.source().id())
                    ? source
                    : source.switchedOn();
        }

        private Protocol asThen(Protocol protocol) {
            boolean same =
                    protocol != null
                            && first.protocol() != null
                            && protocol.code().equals(first.protocol().code())
                            && protocol.version().equals(first.protocol().version());
            return same ? protocol.stillAllowed() : protocol;
        }
    }

    private final Access access;
    private final Parts parts;
    private final EvidenceContext context;
    private final EvidenceStore store;
    private final ApplicationEventPublisher events;
    private final ObjectMapper json;

    TestWriter(
            Access access,
            Parts parts,
            EvidenceContext context,
            EvidenceStore store,
            ApplicationEventPublisher events,
            ObjectMapper json) {
        this.access = access;
        this.parts = parts;
        this.context = context;
        this.store = store;
        this.events = events;
        this.json = json;
    }

    /** A test on its way in. The key makes sure that the same one never stands here twice. */
    record Sent(UUID part, String key, NewEvidence test) {}

    /**
     * What AERIS makes of a test: it can be stored, or it has mistakes and then nothing else matters.
     *
     * @param test as it will be stored, with all cycles of the battery
     */
    record Checked(
            Sent sent,
            NewEvidence test,
            Source source,
            Set<Warning> warnings,
            List<Mistake> mistakes) {}

    String fingerprint(UUID partId, NewEvidence sent) {
        return EvidenceHash.of(partId, json.writeValueAsString(sent));
    }

    /** @param again the test that is stored once more, or nothing for a new one */
    Evidence write(UUID partId, String key, NewEvidence sent, Sender sender, Again again) {
        Checked test =
                check(
                                parts.forTesting(List.of(partId)),
                                List.of(new Sent(partId, key, sent)),
                                sender,
                                again)
                        .getFirst();
        if (!test.mistakes().isEmpty()) throw Refusal.of(test.mistakes());
        return store.get(store(List.of(test), again).getFirst());
    }

    /** Looks at tests that come together, and stores nothing. */
    List<Checked> check(Map<UUID, PartFacts> facts, List<Sent> all, Sender sender, Again again) {
        Map<UUID, Optional<Source>> sources = new HashMap<>();
        Map<ProtocolName, Optional<Protocol>> protocols = new HashMap<>();
        Map<String, Property> properties = context.properties();
        Instant now = context.now();
        List<Checked> checked = new ArrayList<>();
        List<Context> contexts = new ArrayList<>();
        for (Sent sent : all) {
            PartFacts part = facts.get(sent.part());
            NewEvidence test =
                    part.cyclesBefore(sent.test().observedAt())
                            .map(before -> EvidenceCheck.withAllCycles(sent.test(), before))
                            .orElse(sent.test());
            Source source =
                    test.sourceId() == null
                            ? null
                            : sources.computeIfAbsent(test.sourceId(), context::source)
                                    .orElse(null);
            Protocol protocol =
                    test.protocol() == null
                            ? null
                            : protocols
                                    .computeIfAbsent(test.protocol(), context::protocol)
                                    .orElse(null);
            if (again != null) {
                source = again.asThen(source);
                protocol = again.asThen(protocol);
            }
            Context known =
                    new Context(
                            sender,
                            source,
                            context.known(test.sourceId(), test.externalKey()),
                            test.protocol() != null,
                            protocol,
                            properties,
                            part.category(),
                            now,
                            part.madeOn(),
                            part.ratedCapacityAh(),
                            Before.NOTHING);
            contexts.add(known);
            checked.add(
                    new Checked(
                            sent,
                            test,
                            source,
                            Set.of(),
                            EvidenceCheck.mistakes(sent.test(), known)));
        }
        return withWarnings(checked, contexts, again);
    }

    /** A test with a mistake says nothing about the next one, so only the good ones count here. */
    private List<Checked> withWarnings(List<Checked> all, List<Context> contexts, Again again) {
        List<Integer> good =
                IntStream.range(0, all.size())
                        .filter(i -> all.get(i).mistakes().isEmpty())
                        .boxed()
                        .toList();
        if (good.isEmpty()) return all;
        List<UUID> parts = good.stream().map(i -> all.get(i).sent().part()).toList();
        List<NewEvidence> tests = good.stream().map(i -> all.get(i).test()).toList();
        List<Before> before =
                EarlierTests.of(parts, tests, context.before(parts, tests, corrected(again)));
        List<Checked> complete = new ArrayList<>(all);
        for (int n = 0; n < good.size(); n++) {
            Checked one = all.get(good.get(n));
            complete.set(
                    good.get(n),
                    new Checked(
                            one.sent(),
                            one.test(),
                            one.source(),
                            EvidenceCheck.warnings(
                                    one.test(), contexts.get(good.get(n)).with(before.get(n))),
                            List.of()));
        }
        return complete;
    }

    /** Stores tests without a mistake, and tells the other modules once about all of them. */
    List<UUID> store(List<Checked> tests, Again again) {
        boolean demo = context.demo();
        List<EvidenceStore.New> all =
                tests.stream()
                        .map(one ->
                                new EvidenceStore.New(
                                        one.test(),
                                        new Decided(
                                                UuidV7.generate(),
                                                one.sent().part(),
                                                basis(one.source(), one.test().kind(), demo),
                                                one.warnings(),
                                                one.sent().key(),
                                                fingerprint(one.sent().part(), one.sent().test()),
                                                corrected(again),
                                                corrected(again) == null ? null : again.mistake())))
                        .toList();
        store.insert(all, access.organisation(), access.current().person());
        events.publishEvent(
                new TestsStored(
                        all.stream()
                                .map(t ->
                                        new TestsStored.One(
                                                t.decided().id(),
                                                t.decided().part(),
                                                t.test().kind()))
                                .toList()));
        return all.stream().map(t -> t.decided().id()).toList();
    }

    /** The test that gets a new version. One that only moves to another battery stays as it was. */
    private static UUID corrected(Again again) {
        return again == null || again.mistake() == null ? null : again.first().id();
    }

    /**
     * The label follows from the source and never from the sender. A number that a person only reports counts as stated,
     * not as measured. In a demo organisation everything is simulated.
     */
    private static Basis basis(Source source, EvidenceKind kind, boolean demo) {
        if (source.kind() == Source.Kind.SIMULATOR || demo) return Basis.SIMULATED;
        if (kind == EvidenceKind.MAKER_DATA) return Basis.DECLARED;
        return switch (source.kind()) {
            case BENCH_TESTER, LIVE_LINK -> Basis.MEASURED;
            case LOG_FILE -> Basis.ESTIMATED;
            default -> kind == EvidenceKind.INSPECTION ? Basis.MEASURED : Basis.DECLARED;
        };
    }
}
