package aeris.drones.web;

import aeris.drones.application.PlaceService;
import aeris.drones.application.PlaceService.Change;
import aeris.drones.application.PlaceService.Content;
import aeris.shared.web.ApiV3;
import aeris.shared.web.Seen;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;

/** Parts go into drones and come out of them. */
@ApiV3
class PlaceController {
    /** `partId` has to be there, also when it is empty: nobody takes a battery out by forgetting a word. */
    record NewContent(
            @JsonProperty(required = true) UUID partId,
            Instant at,
            UUID takeFrom,
            @Size(min = 3, max = 500) String reason) {}

    private final PlaceService places;

    PlaceController(PlaceService places) {
        this.places = places;
    }

    @PutMapping("/drones/{id}/slots/{slot}")
    ResponseEntity<Change> fill(
            @PathVariable UUID id,
            @PathVariable @Pattern(regexp = "[A-Z0-9._-]{1,64}") String slot,
            @RequestHeader("Idempotency-Key") String key,
            @RequestHeader("If-Match") String seen,
            @Valid @RequestBody NewContent body) {
        Change change =
                places.fill(
                        id,
                        slot,
                        Seen.version(seen),
                        key,
                        new Content(body.partId(), body.at(), body.takeFrom(), body.reason()));
        return Seen.with(ResponseEntity.ok(), change.version(), change);
    }
}
