package aeris.identity.web;

import aeris.identity.api.OrganisationShort;
import aeris.identity.application.PartnerService;
import aeris.identity.application.PartnerService.Partners;
import aeris.shared.web.ApiV3;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;

/** With whom an organisation works. */
@ApiV3
class PartnerController {
    private final PartnerService service;

    PartnerController(PartnerService service) {
        this.service = service;
    }

    @GetMapping("/partners")
    Partners partners() {
        return service.partners();
    }

    @PostMapping("/partners/code")
    Partners newCode() {
        return service.newCode();
    }

    @GetMapping("/partners/{code}")
    OrganisationShort find(@PathVariable @Size(max = 40) String code) {
        return service.find(code);
    }
}
