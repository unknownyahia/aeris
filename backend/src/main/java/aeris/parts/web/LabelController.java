package aeris.parts.web;

import aeris.parts.api.Label;
import aeris.parts.api.PartLabel;
import aeris.parts.api.PartShort;
import aeris.parts.application.LabelService;
import aeris.shared.Page;
import aeris.shared.web.ApiV3;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;

/** Labels for the people of an organisation. What a stranger sees after scanning one: see passport.web. */
@ApiV3
class LabelController {
    record Reason(@NotBlank @Size(min = 3, max = 200) String reason) {}

    private final LabelService labels;

    LabelController(LabelService labels) {
        this.labels = labels;
    }

    @PostMapping("/parts/{id}/labels")
    @ResponseStatus(HttpStatus.CREATED)
    Label replace(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody Reason body) {
        return labels.replace(id, key, body.reason());
    }

    @GetMapping("/labels")
    Page<PartLabel> all(
            @RequestParam(required = false) @Size(max = 40) String category,
            @RequestParam(required = false) @Size(max = 200) String search,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return labels.all(category, search, limit, cursor);
    }

    @GetMapping("/labels/{label}")
    PartShort open(@PathVariable @Size(min = 16, max = 60) String label) {
        return labels.open(label);
    }
}
