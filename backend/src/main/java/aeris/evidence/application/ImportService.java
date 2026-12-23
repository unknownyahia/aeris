package aeris.evidence.application;

import aeris.evidence.api.Import;
import aeris.evidence.api.Import.Reading;
import aeris.evidence.api.Import.Result;
import aeris.evidence.api.Import.Status;
import aeris.evidence.api.ProtocolName;
import aeris.evidence.api.TestsTakenBack;
import aeris.evidence.application.ImportLook.Looked;
import aeris.evidence.application.ImportLook.Row;
import aeris.evidence.domain.BenchCsv;
import aeris.evidence.domain.ImportAdapter;
import aeris.evidence.internal.EvidenceContext;
import aeris.evidence.internal.EvidenceStore;
import aeris.evidence.internal.ImportStore;
import aeris.evidence.internal.ImportStore.Added;
import aeris.evidence.internal.ImportStore.File;
import aeris.evidence.internal.ImportStore.Refused;
import aeris.identity.api.Access;
import aeris.identity.api.Once;
import aeris.identity.api.Permission;
import aeris.parts.api.NumberScheme;
import aeris.parts.api.PartRegistry;
import aeris.parts.api.PartRegistry.NewNumber;
import aeris.parts.api.PartRegistry.NewPart;
import aeris.parts.api.Parts;
import aeris.shared.Days;
import aeris.shared.ErrorCode;
import aeris.shared.Page;
import aeris.shared.Refusal;
import aeris.shared.Refusal.Mistake;
import aeris.shared.UuidV7;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Files with many tests: look first, then add all of them or none, and take the whole file back when it was the wrong one. */
@Service
public class ImportService {
    /**
     * @param sourceId nothing for a list of batteries without tests
     * @param adapter which kind of file it is
     */
    public record NewImport(
            UUID fileId, UUID sourceId, String adapter, ProtocolName protocol, Reading reading) {}

    /** What the numbers in the file are: written on the battery by its maker, or given by this organisation. */
    public enum Numbers {
        MAKER_SERIAL,
        OWN_CODE
    }

    public record NewBatteries(UUID typeId, Numbers scheme, List<String> numbers) {}

    private final Access access;
    private final Once once;
    private final Parts parts;
    private final PartRegistry registry;
    private final ImportStore store;
    private final ImportLook look;
    private final TestWriter tests;
    private final EvidenceStore evidence;
    private final EvidenceContext context;
    private final ApplicationEventPublisher events;

    ImportService(
            Access access,
            Once once,
            Parts parts,
            PartRegistry registry,
            ImportStore store,
            ImportLook look,
            TestWriter tests,
            EvidenceStore evidence,
            EvidenceContext context,
            ApplicationEventPublisher events) {
        this.access = access;
        this.once = once;
        this.parts = parts;
        this.registry = registry;
        this.store = store;
        this.look = look;
        this.tests = tests;
        this.evidence = evidence;
        this.context = context;
        this.events = events;
    }

    /** An empty table to fill in, for whoever has no tester that writes files. A demo gives one with results to try. */
    @Transactional(readOnly = true)
    public String template() {
        access.require(Permission.READ);
        return context.demo() ? DemoTable.of(LocalDate.now(Days.ZONE)) : BenchCsv.TEMPLATE;
    }

    /** Reads the file and keeps what the person said about it. Not one test is stored. */
    @Transactional
    public Import start(String key, NewImport asked) {
        access.require(Permission.EVIDENCE_ADD);
        return once.answer(
                "start import",
                key,
                asked,
                Import.class,
                () -> {
                    ImportAdapter adapter = ImportLook.adapter(asked.adapter());
                    File file =
                            new File(
                                    UuidV7.generate(),
                                    asked.fileId(),
                                    asked.sourceId(),
                                    asked.protocol(),
                                    adapter.name(),
                                    adapter.version(),
                                    asked.reading());
                    List<Mistake> mistakes = look.ofTheForm(file, look.read(file));
                    if (!mistakes.isEmpty()) throw Refusal.of(mistakes);
                    store.insert(file);
                    return summary(file.id());
                });
    }

    @Transactional(readOnly = true)
    public Page<Import> all(int limit, String cursor) {
        access.require(Permission.READ);
        List<String> after = Page.after(cursor, 2);
        return Page.of(
                store.all(
                        after == null ? null : Instant.parse(after.get(0)),
                        after == null ? null : UUID.fromString(after.get(1)),
                        limit + 1),
                limit,
                one -> List.of(one.startedAt(), one.id()));
    }

    /** One file with one page of its rows. `from` is the first row that somebody wants to see. */
    @Transactional(readOnly = true)
    public Import get(UUID id, Result only, int from, int limit, String cursor) {
        access.require(Permission.READ);
        Import one = find(id);
        List<String> after = Page.after(cursor, 1);
        int first = after == null ? from : number(after.getFirst()) + 1;
        Looked looked = look.at(File.of(one), false);
        List<Import.Row> rows =
                one.status() == Status.PREVIEW
                        ? looked.rows().stream().map(ImportLook::view).toList()
                        : look.asItWas(one, looked);
        Page<Import.Row> page =
                Page.of(
                        rows.stream()
                                .filter(row -> only == null || row.result() == only)
                                .filter(row -> row.row() >= first)
                                .limit(limit + 1L)
                                .toList(),
                        limit,
                        row -> List.of(row.row()));
        return view(one, looked, page);
    }

    private static int number(String text) {
        try {
            return Integer.parseInt(text);
        } catch (NumberFormatException notOurs) {
            throw Refusal.of(
                    ErrorCode.BAD_REQUEST, "cursor", "Use the value of `next` as it was given.");
        }
    }

    private Import find(UUID id) {
        return store.find(id).orElseThrow(() -> Refusal.notFound("This file"));
    }

    private Import lock(UUID id) {
        return store.lock(id).orElseThrow(() -> Refusal.notFound("This file"));
    }

    /** The answer to whoever looks at a file for the first time or changed something: the numbers, without the rows. */
    private Import summary(UUID id) {
        Import one = find(id);
        return view(one, look.at(File.of(one), false), new Page<>(List.of(), null));
    }

    /** All tests of the preview, or none of them. */
    @Transactional
    public Import confirm(UUID id, String key) {
        access.require(Permission.EVIDENCE_ADD);
        return once.answer(
                "confirm import",
                key,
                id,
                Import.class,
                () -> {
                    Import one = lock(id);
                    if (one.status() != Status.PREVIEW)
                        throw Refusal.of(
                                ErrorCode.ALREADY_EXISTS,
                                "The tests of this file were added before. Load the page again.");
                    Looked looked = look.at(File.of(one), true);
                    List<Row> added = rows(looked, Result.ADD);
                    if (added.isEmpty())
                        throw Refusal.of(
                                ErrorCode.ALREADY_EXISTS, "There is nothing new in this file.");
                    List<UUID> ids =
                            tests.store(added.stream().map(ImportLook.Row::test).toList(), null);
                    store.finish(
                            id,
                            looked.rows().size(),
                            rows(looked, Result.KNOWN).size(),
                            IntStream.range(0, ids.size())
                                    .mapToObj(i ->
                                            new Added(added.get(i).line().number(), ids.get(i)))
                                    .toList(),
                            rows(looked, Result.REFUSED).stream()
                                    .map(r -> new Refused(r.line().number(), r.code(), r.detail()))
                                    .toList());
                    store.countAnew(ids.size());
                    return find(id);
                });
    }

    private static List<Row> rows(Looked looked, Result result) {
        return looked.rows().stream().filter(r -> r.result() == result).toList();
    }

    /**
     * Every test of the file goes, and stays readable. Tests that a person has judged since then stay as they are, and so do
     * those of a battery that was sold.
     */
    @Transactional
    public Import takeBack(UUID id, String key, String reason) {
        access.require(Permission.EVIDENCE_ADD);
        return once.answer(
                "take import back",
                key,
                List.of(id, reason),
                Import.class,
                () -> {
                    Import one = lock(id);
                    if (one.status() == Status.PREVIEW)
                        throw Refusal.of(
                                ErrorCode.CORRECTION_NOT_ALLOWED,
                                "Nothing of this file was added yet.");
                    if (one.status() == Status.TAKEN_BACK)
                        throw Refusal.of(
                                ErrorCode.ALREADY_CORRECTED,
                                "Somebody took this file back before.");
                    CorrectionService.require(
                            access,
                            one.finishedBy(),
                            one.finishedAt(),
                            "You can take your own files back for 24 hours. For this one, ask the fleet manager or the assessor.");
                    List<UUID> all = store.parts(id);
                    parts.forTesting(all);
                    store.takeBack(id, reason.strip());
                    var wrong = store.stillCounting(id, all);
                    evidence.withdraw(
                            wrong, "Import taken back: " + reason.strip(), null, access.person());
                    if (!wrong.isEmpty())
                        events.publishEvent(
                                new TestsTakenBack(
                                        wrong.stream()
                                                .map(EvidenceStore.Wrong::part)
                                                .distinct()
                                                .toList()));
                    store.countAnew(wrong.size());
                    return find(id);
                });
    }

    /** Registers batteries that stand in the file and that AERIS does not know. Whatever it knows by now is left out. */
    @Transactional
    public Import register(UUID id, String key, NewBatteries asked) {
        access.require(Permission.ASSET_ADD);
        return once.answer(
                "register from import",
                key,
                List.of(id, asked),
                Import.class,
                () -> {
                    Import one = lock(id);
                    if (one.status() != Status.PREVIEW)
                        throw Refusal.of(
                                ErrorCode.ALREADY_EXISTS,
                                "The tests of this file were added before. Load the file again for the new batteries.");
                    Looked looked = look.at(File.of(one), false);
                    List<Mistake> mistakes = new ArrayList<>();
                    for (String number : asked.numbers().stream().distinct().toList())
                        if (looked.unknown().containsKey(number))
                            try {
                                registry.register(battery(one, asked, number));
                            } catch (Refusal refusal) {
                                if ("typeId".equals(refusal.field())) throw refusal;
                                mistakes.add(
                                        new Mistake(
                                                "numbers",
                                                refusal.code(),
                                                number + ": " + refusal.getMessage()));
                            }
                    if (!mistakes.isEmpty()) throw Refusal.of(mistakes);
                    return summary(id);
                });
    }

    private static NewPart battery(Import file, NewBatteries asked, String number) {
        return asked.scheme() == Numbers.OWN_CODE
                ? new NewPart(
                        asked.typeId(),
                        number,
                        List.of(),
                        "Registered from the file %s, which has only our own code."
                                .formatted(file.fileName()),
                        null)
                : new NewPart(
                        asked.typeId(),
                        null,
                        List.of(new NewNumber(NumberScheme.MAKER_SERIAL, number, false, null)),
                        null,
                        null);
    }

    /** A preview shows what the file says at this moment. Afterwards the numbers of the confirmation stand. */
    private Import view(Import one, Looked looked, Page<Import.Row> page) {
        boolean preview = one.status() == Status.PREVIEW;
        List<Row> added = rows(looked, Result.ADD);
        return new Import(
                one.id(),
                one.status(),
                one.fileId(),
                one.fileName(),
                one.source(),
                one.protocol(),
                one.adapter(),
                one.adapterVersion(),
                preview ? looked.content().how() : one.reading(),
                preview ? looked.rows().size() : one.read(),
                preview ? added.size() : one.added(),
                preview ? rows(looked, Result.KNOWN).size() : one.known(),
                preview ? rows(looked, Result.REFUSED).size() : one.refused(),
                preview
                        ? (int) added.stream().map(row -> row.part().id()).distinct().count()
                        : one.batteries(),
                looked.content().onlyBatteries(),
                looked.content().ignored(),
                preview ? look.unknown(looked) : List.of(),
                page.items(),
                page.next(),
                one.startedAt(),
                one.startedBy(),
                one.finishedAt(),
                one.finishedBy(),
                one.takenBack());
    }
}
