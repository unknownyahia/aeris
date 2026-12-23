package aeris.views.web;

import aeris.drones.api.DroneRegister.Names;
import aeris.shared.typed.Text;
import aeris.shared.web.ApiV3;
import aeris.shared.web.Seen;
import aeris.views.application.DroneAnswers;
import aeris.views.application.DroneAnswers.Added;
import aeris.views.application.DroneViews;
import aeris.views.application.DroneViews.Drone;
import aeris.views.application.DroneViews.Summaries;
import aeris.views.application.DroneViews.Wanted;
import com.fasterxml.jackson.annotation.JsonProperty;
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
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;

/** The fleet, and one drone with everything in it. What goes into a drone: drones.web. */
@ApiV3
class DronesController {
    private static final String CODE = "[A-Za-z0-9][A-Za-z0-9._-]{0,63}";
    private static final String CODE_HINT = "Letters, digits, dot, dash and underscore, 64 at most";

    record NewBody(
            @NotNull UUID modelId,
            @NotBlank @Pattern(regexp = CODE, message = CODE_HINT) String code,
            @NotBlank @Size(max = 128) String serialNumber,
            UUID fleetId) {}

    record LineBody(
            @NotBlank @Pattern(regexp = CODE, message = CODE_HINT) String code,
            @NotBlank @Size(max = 128) String serialNumber) {}

    record ManyBody(
            @NotNull UUID modelId,
            UUID fleetId,
            @NotNull @Size(min = 1, max = 500) List<@Valid @NotNull LineBody> drones) {}

    record ChangeBody(
            @Pattern(regexp = CODE, message = CODE_HINT) String code,
            @Size(min = 1, max = 128) String serialNumber,
            @Text @Size(min = 3, max = 500) String reason) {}

    /** `fleetId` has to be there, also when it is empty: nobody takes a drone out of its fleet by forgetting a word. */
    record FleetBody(@JsonProperty(required = true) UUID fleetId) {}

    record UseBody(
            @NotNull Boolean inUse,
            Boolean takeOut,
            @NotBlank @Text @Size(min = 3, max = 500) String reason) {}

    private final DroneViews views;
    private final DroneAnswers answers;

    DronesController(DroneViews views, DroneAnswers answers) {
        this.views = views;
        this.answers = answers;
    }

    @GetMapping("/drones")
    Summaries all(
            @RequestParam(required = false) UUID fleet,
            @RequestParam(required = false) @Size(max = 100) String search,
            @RequestParam(required = false) Wanted health,
            @RequestParam(defaultValue = "false") boolean withWork,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return views.list(fleet, search, health, withWork, limit, cursor);
    }

    @PostMapping("/drones")
    ResponseEntity<Drone> add(
            @RequestHeader("Idempotency-Key") String key, @Valid @RequestBody NewBody body) {
        Drone drone =
                answers.add(
                        key,
                        body.modelId(),
                        body.fleetId(),
                        new Names(body.code(), body.serialNumber()));
        return Seen.with(ResponseEntity.status(HttpStatus.CREATED), drone.version(), drone);
    }

    @PostMapping("/drones/many")
    ResponseEntity<Added> addMany(
            @RequestHeader("Idempotency-Key") String key, @Valid @RequestBody ManyBody body) {
        List<Names> drones =
                body.drones().stream()
                        .map(line -> new Names(line.code(), line.serialNumber()))
                        .toList();
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(answers.addMany(key, body.modelId(), body.fleetId(), drones));
    }

    @GetMapping("/drones/{id}")
    ResponseEntity<Drone> one(@PathVariable UUID id) {
        return answer(views.drone(id));
    }

    @PatchMapping("/drones/{id}")
    ResponseEntity<Drone> change(
            @PathVariable UUID id,
            @RequestHeader("If-Match") String seen,
            @Valid @RequestBody ChangeBody body) {
        Names names = new Names(body.code(), body.serialNumber());
        return answer(answers.rename(id, Seen.version(seen), names, body.reason()));
    }

    @PutMapping("/drones/{id}/fleet")
    ResponseEntity<Drone> move(
            @PathVariable UUID id,
            @RequestHeader("If-Match") String seen,
            @Valid @RequestBody FleetBody body) {
        return answer(answers.move(id, Seen.version(seen), body.fleetId()));
    }

    @PutMapping("/drones/{id}/use")
    ResponseEntity<Drone> use(
            @PathVariable UUID id,
            @RequestHeader("If-Match") String seen,
            @Valid @RequestBody UseBody body) {
        return answer(
                answers.use(
                        id,
                        Seen.version(seen),
                        body.inUse(),
                        Boolean.TRUE.equals(body.takeOut()),
                        body.reason()));
    }

    private static ResponseEntity<Drone> answer(Drone drone) {
        return Seen.with(ResponseEntity.ok(), drone.version(), drone);
    }
}
