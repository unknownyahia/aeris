package aeris.evidence.application;

import aeris.evidence.api.Evidence;
import aeris.evidence.api.EvidenceGateway;
import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.EvidenceValue;
import aeris.evidence.api.NewEvidence;
import aeris.evidence.api.Place;
import aeris.evidence.domain.Sender;
import aeris.evidence.internal.EvidenceContext;
import aeris.evidence.internal.EvidenceStore;
import aeris.evidence.internal.EvidenceStore.Earlier;
import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.parts.api.Parts;
import aeris.shared.EvidenceHash;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Takes in tests from people, devices and the simulator. */
@Service
class EvidenceService implements EvidenceGateway {
    private final Access access;
    private final Once once;
    private final Parts parts;
    private final EvidenceContext context;
    private final EvidenceStore store;
    private final TestWriter tests;

    EvidenceService(
            Access access,
            Once once,
            Parts parts,
            EvidenceContext context,
            EvidenceStore store,
            TestWriter tests) {
        this.access = access;
        this.once = once;
        this.parts = parts;
        this.context = context;
        this.store = store;
        this.tests = tests;
    }

    @Override
    @Transactional
    public Evidence add(String part, String key, NewEvidence test) {
        access.require(Permission.EVIDENCE_ADD);
        UUID partId = parts.called(part);
        UUID device = access.current().device();
        return device != null
                ? fromDevice(device, partId, key, test)
                : once.answer(
                        "add evidence",
                        key,
                        List.of(partId, test),
                        Evidence.class,
                        () -> tests.write(partId, key, context.seen(test), Sender.PERSON, null));
    }

    /** No person asks, so the key is kept with the test itself. Two devices may use the same one by chance. */
    private Evidence fromDevice(UUID device, UUID partId, String key, NewEvidence test) {
        Once.checkKey(key);
        String own = EvidenceHash.of("device", device, key);
        Earlier earlier = store.earlier(own).orElse(null);
        if (earlier == null) return tests.write(partId, own, test, Sender.device(device), null);
        if (!earlier.requestSha256().equals(tests.fingerprint(partId, test)))
            throw Once.usedForSomethingElse();
        return store.get(earlier.id());
    }

    @Override
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Evidence addSimulatedFlight(
            UUID partId, String flight, Instant landedAt, List<EvidenceValue> values) {
        NewEvidence test =
                new NewEvidence(
                        EvidenceKind.FLIGHT_SUMMARY,
                        Place.IN_DRONE,
                        landedAt,
                        context.simulator(),
                        null,
                        values,
                        null,
                        null,
                        flight);
        return tests.write(partId, flight, test, Sender.SIMULATOR, null);
    }
}
