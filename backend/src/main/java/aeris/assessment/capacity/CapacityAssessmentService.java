package aeris.assessment.capacity;

import aeris.assessment.api.Assessment;
import aeris.assessment.capacity.CapacityAssessmentStore.Kept;
import aeris.evidence.api.CapacityTest;
import aeris.evidence.api.CapacityTests;
import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.ProtocolSwitchedOn;
import aeris.evidence.api.TestsStored;
import aeris.identity.api.Access;
import aeris.identity.api.Permission;
import aeris.parts.api.Parts;
import aeris.parts.api.RatedCapacityChanged;
import aeris.shared.EvidenceHash;
import aeris.shared.Page;
import aeris.shared.Portions;
import aeris.shared.Refusal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

/** Calculates a result right after every capacity test, in the same transaction, and keeps every result for ever. */
@Service
public class CapacityAssessmentService {
    private final Access access;
    private final Parts parts;
    private final CapacityTests tests;
    private final CapacityAssessmentStore store;
    private final ObjectMapper json;

    CapacityAssessmentService(
            Access access,
            Parts parts,
            CapacityTests tests,
            CapacityAssessmentStore store,
            ObjectMapper json) {
        this.access = access;
        this.parts = parts;
        this.tests = tests;
        this.store = store;
        this.json = json;
    }

    /** Whatever follows from a result listens later than this, with a higher number. */
    private static final int FIRST = 0;

    @EventListener
    @Order(FIRST)
    @Transactional(propagation = Propagation.MANDATORY)
    void on(TestsStored stored) {
        calculate(
                stored.tests().stream()
                        .filter(test -> test.kind() == EvidenceKind.CAPACITY_TEST)
                        .map(TestsStored.One::evidenceId)
                        .toList());
    }

    /** Tests that waited for an expert to check their protocol count from now on. */
    @EventListener
    @Order(FIRST)
    @Transactional(propagation = Propagation.MANDATORY)
    void on(ProtocolSwitchedOn switchedOn) {
        calculate(tests.with(switchedOn.protocol()));
    }

    /**
     * The maker's number was corrected, so every percentage that was calculated with the old one is wrong. The old
     * results stay, with the capacity they were calculated with, and are marked as replaced.
     */
    @EventListener
    @Order(FIRST)
    @Transactional(propagation = Propagation.MANDATORY)
    void on(RatedCapacityChanged changed) {
        calculate(tests.ofModel(changed.typeId()));
    }

    /** A model can have thousands of tests, and so can a file. */
    private static final int AT_ONCE = 1000;

    /** Stores new results. Where exactly the same was calculated before, nothing is added. */
    private void calculate(List<UUID> all) {
        for (List<UUID> some : Portions.of(all, AT_ONCE)) {
            boolean demo = store.demo();
            Map<UUID, String> last = store.lastInputs(some);
            List<CapacityAssessmentStore.New> results = new ArrayList<>();
            for (CapacityTest test : tests.get(some)) {
                Map<String, Object> inputs = inputs(test);
                String fingerprint =
                        EvidenceHash.of(
                                CapacityRetention.METHOD,
                                CapacityRetention.VERSION,
                                test.evidenceId(),
                                json.writeValueAsString(inputs));
                if (!fingerprint.equals(last.get(test.evidenceId())))
                    results.add(
                            new CapacityAssessmentStore.New(
                                    test.partId(),
                                    test.evidenceId(),
                                    CapacityRetention.of(test, demo),
                                    new Kept(
                                            test.capacityAh(),
                                            test.uncertaintyAh(),
                                            test.ratedCapacityAh(),
                                            test.observedAt(),
                                            test.cycles(),
                                            inputs),
                                    fingerprint));
            }
            store.insert(results, access.organisation(), access.current().person());
        }
    }

    /** Every number and every yes or no that went in, under names that a person understands. */
    private static Map<String, Object> inputs(CapacityTest test) {
        Map<String, Object> inputs = new LinkedHashMap<>();
        inputs.put("measuredCapacityAh", test.capacityAh());
        inputs.put("measurementUncertaintyAh", test.uncertaintyAh());
        inputs.put("ratedCapacityAh", test.ratedCapacityAh());
        inputs.put("basis", test.basis().name());
        inputs.put(
                "protocol",
                test.protocol() == null
                        ? null
                        : test.protocol().code() + " " + test.protocol().version());
        inputs.put("protocolActive", test.protocolActive());
        inputs.put("insideProtocol", test.insideProtocol());
        inputs.put("calibrated", test.calibrated());
        return inputs;
    }

    @Transactional(readOnly = true)
    public Page<Assessment> ofPart(UUID partId, int limit, String cursor) {
        access.require(Permission.READ);
        parts.get(partId);
        List<String> after = Page.after(cursor, 2);
        return Page.of(
                store.ofPart(
                        partId,
                        after == null ? null : Instant.parse(after.get(0)),
                        after == null ? null : UUID.fromString(after.get(1)),
                        limit + 1),
                limit,
                a -> List.of(a.health().assessedAt(), a.id()));
    }

    @Transactional(readOnly = true)
    public Assessment get(UUID id) {
        access.require(Permission.READ);
        return store.get(id).orElseThrow(() -> Refusal.notFound("This result"));
    }
}
