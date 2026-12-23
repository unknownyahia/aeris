package aeris.views.web;

import aeris.shared.Page;
import aeris.shared.web.ApiV3;
import aeris.views.application.HistoryViews;
import aeris.views.application.HistoryViews.Entry;
import aeris.views.application.HistoryViews.Integrity;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;

@ApiV3
class HistoryController {
    private final HistoryViews histories;

    HistoryController(HistoryViews histories) {
        this.histories = histories;
    }

    @GetMapping("/parts/{id}/history")
    Page<Entry> ofPart(
            @PathVariable UUID id,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return histories.ofPart(id, limit, cursor);
    }

    @GetMapping("/drones/{id}/history")
    Page<Entry> ofDrone(
            @PathVariable UUID id,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return histories.ofDrone(id, limit, cursor);
    }

    @GetMapping("/organisation/history")
    Page<Entry> ofOrganisation(
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return histories.ofOrganisation(limit, cursor);
    }

    @GetMapping("/parts/{id}/integrity")
    Integrity integrityOfPart(@PathVariable UUID id) {
        return histories.integrityOfPart(id);
    }

    @GetMapping("/drones/{id}/integrity")
    Integrity integrityOfDrone(@PathVariable UUID id) {
        return histories.integrityOfDrone(id);
    }
}
