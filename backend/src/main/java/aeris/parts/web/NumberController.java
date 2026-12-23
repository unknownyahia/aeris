package aeris.parts.web;

import aeris.parts.api.ElectronicsChange;
import aeris.parts.api.Identifier;
import aeris.parts.api.NumberScheme;
import aeris.parts.api.NumberStatus;
import aeris.parts.api.PartRegistry.NewNumber;
import aeris.parts.application.NumberService;
import aeris.parts.application.NumberService.AddedNumber;
import aeris.parts.application.NumberService.NewElectronics;
import aeris.shared.typed.Text;
import aeris.shared.web.ApiV3;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;

/** Numbers and electronics of a part. Registering a part and its facts: see views.web. */
@ApiV3
class NumberController {
    record AddBody(
            @NotNull NumberScheme scheme,
            @NotBlank @Size(max = 256) String value,
            Boolean disputed,
            @Text @Size(min = 3, max = 500) String note,
            UUID replaces,
            End endsAs) {}

    enum End {
        REPLACED,
        WRONG
    }

    record ChangeBody(
            @NotNull NumberStatus status, @NotBlank @Size(min = 3, max = 500) String note) {}

    record Number(@NotNull NumberScheme scheme, @NotBlank @Size(max = 256) String value) {}

    record ElectronicsBody(
            @NotNull Instant changedAt,
            @Min(0) @Max(100_000) Integer oldCycles,
            @Text @Size(min = 3, max = 500) String note,
            UUID replaces,
            @Valid Number newNumber) {}

    private final NumberService service;

    NumberController(NumberService service) {
        this.service = service;
    }

    @PostMapping("/parts/{id}/identifiers")
    @ResponseStatus(HttpStatus.CREATED)
    Identifier add(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody AddBody body) {
        return service.add(
                id,
                key,
                new AddedNumber(
                        body.scheme(),
                        body.value(),
                        Boolean.TRUE.equals(body.disputed()),
                        body.note(),
                        body.replaces(),
                        body.endsAs() == End.WRONG ? NumberStatus.WRONG : NumberStatus.REPLACED));
    }

    @PatchMapping("/parts/{id}/identifiers/{number}")
    Identifier change(
            @PathVariable UUID id, @PathVariable UUID number, @Valid @RequestBody ChangeBody body) {
        return service.change(id, number, body.status(), body.note());
    }

    @PostMapping("/parts/{id}/electronics-changes")
    @ResponseStatus(HttpStatus.CREATED)
    ElectronicsChange electronics(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody ElectronicsBody body) {
        return service.replaceElectronics(
                id,
                key,
                new NewElectronics(
                        body.changedAt(),
                        body.oldCycles(),
                        body.note(),
                        body.replaces(),
                        body.newNumber() == null
                                ? null
                                : new NewNumber(
                                        body.newNumber().scheme(),
                                        body.newNumber().value(),
                                        false,
                                        null)));
    }
}
