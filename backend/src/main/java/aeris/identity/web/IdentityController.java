package aeris.identity.web;

import aeris.identity.api.OrganisationShort;
import aeris.identity.api.Role;
import aeris.identity.application.IdentityService;
import aeris.identity.application.IdentityService.*;
import aeris.shared.Page;
import aeris.shared.web.ApiV3;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

/** The addresses under Me, People and Fleets in openapi.yaml. */
@ApiV3
class IdentityController {
    record NewOrganisation(
            @NotBlank @Size(max = 160) String name,
            @NotNull Kind kind,
            @NotNull
                    @Pattern(
                            regexp = "[A-Z]{2}",
                            message = "Two capital letters, for example QA for Qatar")
                    String country) {}

    record Secret(@NotBlank @Size(min = 40, max = 64) String secret) {}

    record Name(@NotBlank @Size(max = 160) String name) {}

    record MemberChange(Role role, @Size(max = 500) List<@NotNull UUID> fleets) {}

    record NewInvitation(
            @NotBlank @Email(message = "This is not an e-mail address") @Size(max = 254)
                    String email,
            @NotNull Role role) {}

    record NewFleet(
            @NotNull
                    @Pattern(
                            regexp = "[A-Z0-9][A-Z0-9._-]{0,63}",
                            message =
                                    "Capital letters, digits, dot, dash and underscore, 64 at most")
                    String code,
            @NotBlank @Size(max = 160) String name) {}

    record Items<T>(List<T> items) {}

    private final IdentityService service;

    IdentityController(IdentityService service) {
        this.service = service;
    }

    @GetMapping("/me")
    Me me() {
        return service.me();
    }

    @PostMapping("/organisations")
    @ResponseStatus(HttpStatus.CREATED)
    Organisation create(
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody NewOrganisation body) {
        return service.create(key, body.name(), body.kind(), body.country());
    }

    @PostMapping("/invitations/accept")
    OrganisationShort accept(@Valid @RequestBody Secret body) {
        return service.accept(body.secret());
    }

    @PatchMapping("/organisation")
    Organisation rename(@Valid @RequestBody Name body) {
        return service.rename(body.name());
    }

    @GetMapping("/members")
    Page<Member> members(
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return service.members(limit, cursor);
    }

    @PatchMapping("/members/{id}")
    Member change(@PathVariable UUID id, @Valid @RequestBody MemberChange body) {
        return service.change(id, body.role(), body.fleets());
    }

    @DeleteMapping("/members/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void end(@PathVariable UUID id) {
        service.end(id);
    }

    @GetMapping("/invitations")
    Items<Invitation> invitations() {
        return new Items<>(service.invitations());
    }

    @PostMapping("/invitations")
    @ResponseStatus(HttpStatus.CREATED)
    Invitation invite(
            @RequestHeader("Idempotency-Key") String key, @Valid @RequestBody NewInvitation body) {
        return service.invite(key, body.email(), body.role());
    }

    @DeleteMapping("/invitations/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void withdraw(@PathVariable UUID id) {
        service.withdraw(id);
    }

    @GetMapping("/fleets")
    Items<Fleet> fleets() {
        return new Items<>(service.fleets());
    }

    @PostMapping("/fleets")
    @ResponseStatus(HttpStatus.CREATED)
    Fleet addFleet(
            @RequestHeader("Idempotency-Key") String key, @Valid @RequestBody NewFleet body) {
        return service.addFleet(key, body.code(), body.name());
    }

    @PatchMapping("/fleets/{id}")
    Fleet renameFleet(@PathVariable UUID id, @Valid @RequestBody Name body) {
        return service.renameFleet(id, body.name());
    }
}
