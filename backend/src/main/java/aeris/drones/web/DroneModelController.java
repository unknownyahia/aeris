package aeris.drones.web;

import aeris.drones.api.DroneModel;
import aeris.drones.application.DroneModelService;
import aeris.drones.application.DroneModelService.NewModel;
import aeris.shared.web.ApiV3;
import aeris.shared.web.Seen;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;

/** Kinds of drones. */
@ApiV3
class DroneModelController {
    record Body(
            @NotBlank @Size(max = 128) String maker,
            @NotBlank @Size(max = 128) String name,
            @NotNull @Min(1) @Max(8) Integer batteries,
            @NotNull @Min(0) @Max(16) Integer motors) {
        private NewModel model() {
            return new NewModel(maker, name, batteries, motors);
        }
    }

    record Models(List<DroneModel> items) {}

    private final DroneModelService service;

    DroneModelController(DroneModelService service) {
        this.service = service;
    }

    @GetMapping("/drone-models")
    Models all() {
        return new Models(service.models());
    }

    @PostMapping("/drone-models")
    ResponseEntity<DroneModel> add(
            @RequestHeader("Idempotency-Key") String key, @Valid @RequestBody Body body) {
        DroneModel model = service.add(key, body.model());
        return Seen.with(ResponseEntity.status(HttpStatus.CREATED), model.version(), model);
    }

    @PutMapping("/drone-models/{id}")
    ResponseEntity<DroneModel> change(
            @PathVariable UUID id,
            @RequestHeader("If-Match") String seen,
            @Valid @RequestBody Body body) {
        DroneModel model = service.change(id, Seen.version(seen), body.model());
        return Seen.with(ResponseEntity.ok(), model.version(), model);
    }
}
