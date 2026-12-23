package aeris.parts.web;

import aeris.parts.api.BatteryModel;
import aeris.parts.api.PartType;
import aeris.parts.application.PartTypeService;
import aeris.parts.application.PartTypeService.NewPartType;
import aeris.shared.Page;
import aeris.shared.typed.Text;
import aeris.shared.web.ApiV3;
import aeris.shared.web.Seen;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;

/** The addresses under Part types in openapi.yaml. */
@ApiV3
class PartTypeController {
    record Body(
            @NotBlank @Size(max = 64) String code,
            @NotBlank @Size(max = 128) String name,
            @NotNull
                    @Pattern(
                            regexp = "[A-Z][A-Z0-9_]{1,63}",
                            message = "must be a word in capital letters, for example BATTERY")
                    String category,
            @NotBlank @Size(max = 128) String maker,
            @Text @Size(max = 128) String makerPartNumber,
            @Valid BatteryModel battery) {
        private NewPartType input() {
            return new NewPartType(code, name, category, maker, makerPartNumber, battery);
        }
    }

    private final PartTypeService service;

    PartTypeController(PartTypeService service) {
        this.service = service;
    }

    @GetMapping("/part-types")
    Page<PartType> types(
            @RequestParam(required = false) @Size(max = 64) String category,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return service.types(category, limit, cursor);
    }

    @GetMapping("/part-types/{id}")
    ResponseEntity<PartType> type(@PathVariable UUID id) {
        PartType type = service.type(id);
        return Seen.with(ResponseEntity.ok(), type.version(), type);
    }

    @PostMapping("/part-types")
    ResponseEntity<PartType> add(
            @RequestHeader("Idempotency-Key") String key, @Valid @RequestBody Body body) {
        PartType type = service.add(key, body.input());
        return Seen.with(ResponseEntity.status(HttpStatus.CREATED), type.version(), type);
    }

    @PutMapping("/part-types/{id}")
    ResponseEntity<PartType> change(
            @PathVariable UUID id,
            @RequestHeader("If-Match") String seen,
            @Valid @RequestBody Body body) {
        PartType type = service.change(id, Seen.version(seen), body.input());
        return Seen.with(ResponseEntity.ok(), type.version(), type);
    }
}
