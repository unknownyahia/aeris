package aeris.evidence.web;

import aeris.evidence.api.Evidence;
import aeris.evidence.api.EvidenceKind;
import aeris.evidence.api.ProtocolName;
import aeris.evidence.application.EvidenceReader;
import aeris.evidence.application.SourceService;
import aeris.evidence.application.SourceService.NewSource;
import aeris.evidence.application.SourceService.ProtocolView;
import aeris.evidence.application.SourceService.SourceView;
import aeris.evidence.application.TestTable;
import aeris.evidence.domain.Source;
import aeris.shared.Page;
import aeris.shared.Refusal;
import aeris.shared.web.ApiV3;
import aeris.shared.web.TableFile;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/** The addresses under Sources in openapi.yaml, and reading tests. Adding a test: see assessment.web. */
@ApiV3
class EvidenceController {
    record Items<T>(List<T> items) {}

    record SourceBody(
            @NotNull Source.Kind kind,
            @NotBlank @Size(max = 160) String name,
            @Size(max = 128) String maker,
            @Size(max = 128) String model,
            @Size(max = 128) String serialNumber,
            @Size(max = 256) String calibrationReference,
            LocalDate calibratedUntil) {}

    record SourceChange(
            @Size(max = 256) String calibrationReference,
            LocalDate calibratedUntil,
            Boolean active) {}

    record Review(
            @NotBlank @Size(min = 3, max = 160) String reviewedBy, @NotNull LocalDate reviewedOn) {}

    private final EvidenceReader tests;
    private final TestTable table;
    private final SourceService sources;

    EvidenceController(EvidenceReader tests, TestTable table, SourceService sources) {
        this.tests = tests;
        this.table = table;
        this.sources = sources;
    }

    @GetMapping("/parts/{id}/evidence")
    Page<Evidence> ofPart(
            @PathVariable UUID id,
            @RequestParam(required = false) Set<EvidenceKind> kind,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return tests.ofPart(id, kind == null ? Set.of() : kind, limit, cursor);
    }

    @GetMapping("/evidence")
    ResponseEntity<String> table(
            @RequestParam(required = false) LocalDate from,
            @RequestParam(required = false) LocalDate until) {
        return TableFile.of("tests.csv", table.of(from, until));
    }

    @GetMapping("/evidence/{id}")
    Evidence get(@PathVariable UUID id) {
        return tests.get(id);
    }

    @GetMapping("/sources")
    Items<SourceView> sources() {
        return new Items<>(sources.sources());
    }

    @PostMapping("/sources")
    @ResponseStatus(HttpStatus.CREATED)
    SourceView add(
            @RequestHeader("Idempotency-Key") String key, @Valid @RequestBody SourceBody body) {
        return sources.add(
                key,
                new NewSource(
                        body.kind(),
                        body.name(),
                        body.maker(),
                        body.model(),
                        body.serialNumber(),
                        body.calibrationReference(),
                        body.calibratedUntil()));
    }

    @PatchMapping("/sources/{id}")
    SourceView change(@PathVariable UUID id, @Valid @RequestBody SourceChange body) {
        return sources.change(
                id, body.calibrationReference(), body.calibratedUntil(), body.active());
    }

    @GetMapping("/test-protocols")
    Items<ProtocolView> protocols() {
        return new Items<>(sources.protocols());
    }

    @PostMapping("/test-protocols/{id}/activation")
    ProtocolView activate(@PathVariable String id, @Valid @RequestBody Review body) {
        String[] name = id.split(":", -1);
        if (name.length != 2) throw Refusal.notFound("This protocol");
        return sources.activate(
                new ProtocolName(name[0], name[1]), body.reviewedBy(), body.reviewedOn());
    }
}
