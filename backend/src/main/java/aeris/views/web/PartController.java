package aeris.views.web;

import aeris.parts.api.BatteryUnit;
import aeris.parts.api.NumberScheme;
import aeris.parts.api.PartRegistry.NewNumber;
import aeris.parts.api.PartRegistry.NewPart;
import aeris.parts.api.PartRegistry.PartChange;
import aeris.shared.typed.Text;
import aeris.shared.web.ApiV3;
import aeris.shared.web.Seen;
import aeris.views.application.NumberViews;
import aeris.views.application.NumberViews.NumberCheck;
import aeris.views.application.PartAnswers;
import aeris.views.application.PartViews;
import aeris.views.application.PartViews.Part;
import aeris.views.application.PartViews.State;
import aeris.views.application.PartViews.Summaries;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;

/** Every address that answers with a part. Numbers, sharing and handing over: see parts.web. */
@ApiV3
class PartController {
    private static final String CODE = "[A-Za-z0-9][A-Za-z0-9._-]{0,63}";
    private static final String CODE_HINT = "Letters, digits, dot, dash and underscore, 64 at most";

    record NumberBody(
            @NotNull NumberScheme scheme,
            @NotBlank @Size(max = 256) String value,
            Boolean disputed,
            @Text @Size(min = 3, max = 500) String note) {
        private NewNumber number() {
            return new NewNumber(scheme, value, Boolean.TRUE.equals(disputed), note);
        }
    }

    record NewBody(
            @NotNull UUID typeId,
            @Pattern(regexp = CODE, message = CODE_HINT) String code,
            @Valid @Size(max = 5) List<@NotNull NumberBody> identifiers,
            @Text @Size(min = 3, max = 500) String noNumberReason,
            @Valid BatteryUnit battery) {
        private NewPart part() {
            return new NewPart(
                    typeId,
                    code,
                    identifiers == null
                            ? List.of()
                            : identifiers.stream().map(NumberBody::number).toList(),
                    noNumberReason,
                    battery);
        }
    }

    record ChangeBody(
            @Pattern(regexp = CODE, message = CODE_HINT) String code, @Valid BatteryUnit battery) {}

    private final PartViews views;
    private final PartAnswers answers;
    private final NumberViews numbers;

    PartController(PartViews views, PartAnswers answers, NumberViews numbers) {
        this.views = views;
        this.answers = answers;
        this.numbers = numbers;
    }

    @GetMapping("/parts")
    Summaries list(
            @RequestParam(required = false) @Size(max = 64) String category,
            @RequestParam(required = false) State where,
            @RequestParam(required = false) @Size(max = 100) String search,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return views.list(category, where, search, limit, cursor);
    }

    @PostMapping("/parts")
    ResponseEntity<Part> add(
            @RequestHeader("Idempotency-Key") String key, @Valid @RequestBody NewBody body) {
        Part part = answers.add(key, body.part());
        return Seen.with(ResponseEntity.status(HttpStatus.CREATED), part.version(), part);
    }

    @GetMapping("/parts/{id}")
    ResponseEntity<Part> get(@PathVariable UUID id) {
        Part part = views.part(id);
        return Seen.with(ResponseEntity.ok(), part.version(), part);
    }

    @PatchMapping("/parts/{id}")
    ResponseEntity<Part> change(
            @PathVariable UUID id,
            @RequestHeader("If-Match") String seen,
            @Valid @RequestBody ChangeBody body) {
        Part part =
                answers.change(id, Seen.version(seen), new PartChange(body.code(), body.battery()));
        return Seen.with(ResponseEntity.ok(), part.version(), part);
    }

    @GetMapping("/part-types/{id}/numbers")
    NumberCheck check(
            @PathVariable UUID id, @RequestParam @NotBlank @Size(max = 256) String value) {
        return numbers.check(id, value);
    }
}
