package aeris.drones.web;

import aeris.drones.application.MaintenanceService;
import aeris.drones.application.MaintenanceService.Kind;
import aeris.drones.application.MaintenanceService.Recorded;
import aeris.drones.application.MaintenanceService.Work;
import aeris.shared.typed.Text;
import aeris.shared.web.ApiV3;
import aeris.shared.web.Seen;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;

/** What somebody did to a drone without changing what is in it. */
@ApiV3
class MaintenanceController {
    record NewWork(
            @NotNull Kind kind,
            @Pattern(regexp = "[A-Z0-9._-]{1,64}") String slot,
            @NotNull @Text @Size(min = 3, max = 500) String what,
            Instant at) {}

    private final MaintenanceService service;

    MaintenanceController(MaintenanceService service) {
        this.service = service;
    }

    @PostMapping("/drones/{id}/maintenance")
    ResponseEntity<Recorded> record(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody NewWork body) {
        Recorded done =
                service.record(id, key, new Work(body.kind(), body.slot(), body.what(), body.at()));
        return Seen.with(ResponseEntity.status(HttpStatus.CREATED), done.version(), done);
    }
}
