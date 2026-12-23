package aeris.parts.web;

import aeris.parts.api.AccessGrant;
import aeris.parts.api.AccessGrant.Direction;
import aeris.parts.application.SharingService;
import aeris.parts.application.SharingService.NewGrant;
import aeris.parts.application.SharingService.Question;
import aeris.parts.application.SharingService.Transfer;
import aeris.shared.Page;
import aeris.shared.web.ApiV3;
import aeris.shared.web.Seen;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;

/** The addresses under Sharing in openapi.yaml, and how a part changes hands. */
@ApiV3
class SharingController {
    record GrantBody(
            @NotNull UUID toOrganisationId,
            UUID droneId,
            UUID partId,
            @NotNull Boolean canAddEvidence,
            @NotNull Boolean canChangeParts,
            @NotBlank @Size(min = 3, max = 500) String purpose,
            @NotNull Instant until) {}

    record TransferBody(
            UUID newOwnerId, UUID newHolderId, @NotBlank @Size(min = 3, max = 500) String reason) {}

    private final SharingService service;

    SharingController(SharingService service) {
        this.service = service;
    }

    @GetMapping("/access-grants")
    Page<AccessGrant> list(
            @RequestParam(required = false) Direction direction,
            @RequestParam(required = false) UUID partId,
            @RequestParam(required = false) UUID droneId,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return service.list(new Question(direction, partId, droneId), limit, cursor);
    }

    @PostMapping("/access-grants")
    @ResponseStatus(HttpStatus.CREATED)
    AccessGrant give(
            @RequestHeader("Idempotency-Key") String key, @Valid @RequestBody GrantBody body) {
        return service.give(
                key,
                new NewGrant(
                        body.toOrganisationId(),
                        body.droneId(),
                        body.partId(),
                        body.canAddEvidence(),
                        body.canChangeParts(),
                        body.purpose(),
                        body.until()));
    }

    @DeleteMapping("/access-grants/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void withdraw(@PathVariable UUID id) {
        service.withdraw(id);
    }

    @PostMapping("/parts/{id}/transfer")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void transfer(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @RequestHeader("If-Match") String seen,
            @Valid @RequestBody TransferBody body) {
        service.transfer(
                id,
                key,
                Seen.version(seen),
                new Transfer(body.newOwnerId(), body.newHolderId(), body.reason()));
    }
}
