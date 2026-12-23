package aeris.evidence.application;

import aeris.evidence.api.Corrections;
import aeris.evidence.api.Evidence;
import aeris.evidence.api.NewEvidence;
import aeris.evidence.api.StoredFile;
import aeris.evidence.api.TestsTakenBack;
import aeris.evidence.application.TestWriter.Again;
import aeris.evidence.domain.EvidenceCheck;
import aeris.evidence.domain.Sender;
import aeris.evidence.domain.Source;
import aeris.evidence.internal.EvidenceContext;
import aeris.evidence.internal.EvidenceStore;
import aeris.evidence.internal.EvidenceStore.Wrong;
import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.identity.api.PersonShort;
import aeris.parts.api.Parts;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import java.time.Duration;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Puts mistakes right. Nothing disappears: the wrong test stays readable, with the reason and the name. */
@Service
class CorrectionService implements Corrections {
    /** So long, people put their own slips right without asking anybody. */
    private static final Duration OWN_SLIP = Duration.ofHours(24);

    private final Access access;
    private final Once once;
    private final Parts parts;
    private final EvidenceContext context;
    private final EvidenceStore store;
    private final TestWriter tests;
    private final ApplicationEventPublisher events;

    CorrectionService(
            Access access,
            Once once,
            Parts parts,
            EvidenceContext context,
            EvidenceStore store,
            TestWriter tests,
            ApplicationEventPublisher events) {
        this.access = access;
        this.once = once;
        this.parts = parts;
        this.context = context;
        this.store = store;
        this.tests = tests;
        this.events = events;
    }

    @Override
    @Transactional
    public Evidence correct(UUID wrongId, String key, String reason, NewEvidence right) {
        access.require(Permission.EVIDENCE_ADD);
        return once.answer(
                "correct evidence",
                key,
                List.of(wrongId, reason, right),
                Evidence.class,
                () -> {
                    Evidence wrong = mayChange(wrongId);
                    if (right.kind() != wrong.kind())
                        throw Refusal.of(
                                ErrorCode.CORRECTION_NOT_ALLOWED,
                                "evidence.kind",
                                "A correction is about the same kind of test.");
                    if (isSimulator(wrong))
                        throw Refusal.of(
                                ErrorCode.CORRECTION_NOT_ALLOWED,
                                "Nobody measured this. A simulated flight can only be taken back.");
                    // The number in the other system stays with the first record.
                    NewEvidence test = context.seen(right).withoutKey();
                    try {
                        return tests.write(
                                wrong.partId(),
                                key,
                                test,
                                Sender.PERSON,
                                new Again(wrong, reason.strip()));
                    } catch (Refusal refusal) {
                        throw inside("evidence", refusal);
                    }
                });
    }

    @Override
    @Transactional
    public Withdrawn withdraw(UUID wrongId, String key, String reason, String belongsTo) {
        access.require(Permission.EVIDENCE_ADD);
        return once.answer(
                "withdraw evidence",
                key,
                Arrays.asList(wrongId, reason, belongsTo),
                Withdrawn.class,
                () -> {
                    Evidence wrong = mayChange(wrongId);
                    Evidence moved = belongsTo == null ? null : move(wrong, key, belongsTo);
                    store.withdraw(
                            List.of(new Wrong(wrongId, wrong.partId())),
                            reason.strip(),
                            moved == null ? null : moved.id(),
                            access.person());
                    events.publishEvent(new TestsTakenBack(List.of(wrong.partId())));
                    return new Withdrawn(store.get(wrongId), moved);
                });
    }

    private Evidence move(Evidence wrong, String key, String belongsTo) {
        UUID right;
        try {
            right = parts.called(belongsTo);
        } catch (Refusal refusal) {
            throw Refusal.of(refusal.code(), "belongsTo", refusal.getMessage());
        }
        if (right.equals(wrong.partId()))
            throw Refusal.of(
                    ErrorCode.CORRECTION_NOT_ALLOWED,
                    "belongsTo",
                    "That is the battery where the test stands already.");
        if (isSimulator(wrong))
            throw Refusal.of(
                    ErrorCode.CORRECTION_NOT_ALLOWED,
                    "belongsTo",
                    "A simulated flight stays where it is, or is taken back.");
        String first = "First entered at " + parts.get(wrong.partId()).code();
        NewEvidence same =
                new NewEvidence(
                        wrong.kind(),
                        wrong.place(),
                        wrong.observedAt(),
                        wrong.source().id(),
                        wrong.protocol(),
                        EvidenceCheck.asOnTheDisplay(wrong.values()),
                        wrong.files().stream()
                                .filter(f -> f.state() != StoredFile.State.BLOCKED)
                                .map(StoredFile::id)
                                .toList(),
                        Stream.of(wrong.note(), first)
                                .filter(text -> text != null)
                                .reduce((a, b) -> a + "\n" + b)
                                .orElseThrow(),
                        null);
        try {
            return tests.write(right, key, same, Sender.PERSON, new Again(wrong, null));
        } catch (Refusal refusal) {
            throw Refusal.of(
                    refusal.code(),
                    "belongsTo",
                    "The test does not fit to that battery. " + refusal.getMessage());
        }
    }

    /** A test of the own organisation that still counts, and that this person may put right. */
    private Evidence mayChange(UUID id) {
        // From here on nobody else changes a test of this part. So of two people, the second one
        // sees what the first one did.
        parts.forTesting(store.get(id).partId());
        Evidence wrong = store.get(id);
        if (!wrong.organisation().id().equals(access.organisation()))
            throw Refusal.of(
                    ErrorCode.CORRECTION_NOT_ALLOWED,
                    "Another organisation wrote this test. Add a remark instead.");
        require(
                access,
                wrong.person(),
                wrong.recordedAt(),
                "You can put your own tests right for 24 hours. For this one, ask the fleet manager or the assessor.");
        if (wrong.correctedBy() != null)
            throw Refusal.of(
                    ErrorCode.ALREADY_CORRECTED,
                    "Somebody corrected this test before. Load the page again and look at the new one.");
        if (wrong.withdrawn() != null)
            throw Refusal.of(ErrorCode.ALREADY_CORRECTED, "Somebody took this test back before.");
        return wrong;
    }

    /** @param otherwise what somebody reads who may not */
    static void require(Access access, PersonShort who, Instant since, String otherwise) {
        boolean own = who != null && who.id().equals(access.person());
        boolean fresh = since.plus(OWN_SLIP).isAfter(Instant.now());
        if (!access.has(Permission.EVIDENCE_CORRECT) && !(own && fresh))
            throw Refusal.of(ErrorCode.PERMISSION_MISSING, otherwise);
    }

    private static boolean isSimulator(Evidence test) {
        return Source.Kind.SIMULATOR.name().equals(test.source().kind());
    }

    /** The test stands inside another shape, so the names of its fields do too. */
    private static Refusal inside(String shape, Refusal refusal) {
        List<Mistake> mistakes =
                refusal.mistakes().stream()
                        .map(m -> new Mistake(shape + "." + m.field(), m.code(), m.detail()))
                        .toList();
        return mistakes.isEmpty() ? refusal : Refusal.of(mistakes);
    }
}
