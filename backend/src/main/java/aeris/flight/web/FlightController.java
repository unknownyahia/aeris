package aeris.flight.web;

import aeris.flight.api.FlightNow;
import aeris.flight.api.LegNews;
import aeris.flight.application.FlightService;
import aeris.flight.application.FlightService.Order;
import aeris.flight.domain.Autopilot.Sticks;
import aeris.shared.web.ApiV3;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

/** A simulated drone in the air. */
@ApiV3
class FlightController {
    /** How far a stick is pushed. Without a number it stands in the middle. */
    record NewOrder(
            @NotNull Order order,
            @DecimalMin("1") @DecimalMax("100") Double charge,
            @DecimalMin("-1") @DecimalMax("1") Double forward,
            @DecimalMin("-1") @DecimalMax("1") Double sideways,
            @DecimalMin("-1") @DecimalMax("1") Double up,
            @DecimalMin("-1") @DecimalMax("1") Double turn) {
        Sticks sticks() {
            return new Sticks(middle(forward), middle(sideways), middle(up), middle(turn));
        }

        private static double middle(Double pushed) {
            return pushed == null ? 0 : pushed;
        }
    }

    private final FlightService flights;

    FlightController(FlightService flights) {
        this.flights = flights;
    }

    @GetMapping("/drones/{id}/flight")
    ResponseEntity<FlightNow> look(@PathVariable UUID id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(flights.look(id));
    }

    @PostMapping("/drones/{id}/flight/orders")
    ResponseEntity<LegNews> order(@PathVariable UUID id, @Valid @RequestBody NewOrder body) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(flights.order(id, body.order(), body.charge(), body.sticks()));
    }
}
