package aeris.evidence.web;

import aeris.evidence.api.Import;
import aeris.evidence.api.Import.Dates;
import aeris.evidence.api.Import.Decimal;
import aeris.evidence.api.Import.Reading;
import aeris.evidence.api.Import.Result;
import aeris.evidence.api.ProtocolName;
import aeris.evidence.application.ImportService;
import aeris.evidence.application.ImportService.NewBatteries;
import aeris.evidence.application.ImportService.NewImport;
import aeris.evidence.application.ImportService.Numbers;
import aeris.shared.Page;
import aeris.shared.web.ApiV3;
import aeris.shared.web.TableFile;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;

/** The addresses under Imports in openapi.yaml. */
@ApiV3
class ImportController {
    record Start(
            @NotNull UUID fileId,
            UUID sourceId,
            @Size(max = 64) String adapter,
            @Valid ProtocolName protocol,
            ZoneId timeZone,
            @DecimalMin(value = "0", inclusive = false) BigDecimal uncertaintyAh,
            Decimal decimal,
            Dates dates) {}

    record Reason(@NotBlank @Size(min = 3, max = 500) String reason) {}

    record Batteries(
            @NotNull UUID typeId,
            @NotNull Numbers scheme,
            @NotNull @Size(min = 1, max = 500) List<@NotBlank @Size(max = 128) String> numbers) {}

    private final ImportService imports;

    ImportController(ImportService imports) {
        this.imports = imports;
    }

    @GetMapping("/imports")
    Page<Import> all(
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return imports.all(limit, cursor);
    }

    @GetMapping("/imports/template")
    ResponseEntity<String> template() {
        return TableFile.of("tests.csv", imports.template());
    }

    @PostMapping("/imports")
    @ResponseStatus(HttpStatus.CREATED)
    Import start(@RequestHeader("Idempotency-Key") String key, @Valid @RequestBody Start body) {
        return imports.start(
                key,
                new NewImport(
                        body.fileId(),
                        body.sourceId(),
                        body.adapter() == null ? "bench-csv" : body.adapter(),
                        body.protocol(),
                        new Reading(
                                body.timeZone(),
                                body.decimal(),
                                body.dates(),
                                body.uncertaintyAh())));
    }

    @GetMapping("/imports/{id}")
    Import get(
            @PathVariable UUID id,
            @RequestParam(required = false) Result result,
            @RequestParam(defaultValue = "1") @Min(1) int from,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return imports.get(id, result, from, limit, cursor);
    }

    @PostMapping("/imports/{id}/confirmation")
    Import confirm(@PathVariable UUID id, @RequestHeader("Idempotency-Key") String key) {
        return imports.confirm(id, key);
    }

    @PostMapping("/imports/{id}/withdrawal")
    Import takeBack(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody Reason body) {
        return imports.takeBack(id, key, body.reason());
    }

    @PostMapping("/imports/{id}/batteries")
    Import register(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody Batteries body) {
        return imports.register(
                id, key, new NewBatteries(body.typeId(), body.scheme(), body.numbers()));
    }
}
