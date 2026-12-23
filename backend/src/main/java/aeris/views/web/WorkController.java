package aeris.views.web;

import aeris.decisions.api.Colleague;
import aeris.decisions.api.WorkDesk;
import aeris.decisions.api.WorkKind;
import aeris.shared.typed.Text;
import aeris.shared.web.ApiV3;
import aeris.views.application.WorkViews;
import aeris.views.application.WorkViews.Item;
import aeris.views.application.WorkViews.Queue;
import aeris.views.application.WorkViews.Status;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

/** The addresses under Work in openapi.yaml. */
@ApiV3
class WorkController {
    /** Without `assignedTo` nothing changes there. With an empty one it belongs to nobody any more. */
    record Change(
            Optional<UUID> assignedTo, @Text @Size(min = 3, max = 500) String dismissReason) {}

    private final WorkViews views;
    private final WorkDesk desk;
    private final TransactionTemplate transaction;

    WorkController(WorkViews views, WorkDesk desk, TransactionTemplate transaction) {
        this.views = views;
        this.desk = desk;
        this.transaction = transaction;
    }

    @GetMapping("/work-items")
    Queue queue(
            @RequestParam(defaultValue = "OPEN") Status status,
            @RequestParam(required = false) WorkKind kind,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return views.queue(status, kind, limit, cursor);
    }

    @GetMapping("/work-items/{id}")
    Item get(@PathVariable UUID id) {
        return views.item(id);
    }

    @GetMapping("/work-items/{id}/people")
    Map<String, List<Colleague>> people(@PathVariable UUID id) {
        return Map.of("items", desk.colleagues(id));
    }

    @PatchMapping("/work-items/{id}")
    Item change(@PathVariable UUID id, @Valid @RequestBody Change body) {
        return transaction.execute(status -> {
            desk.change(id, body.assignedTo(), body.dismissReason());
            return views.item(id);
        });
    }
}
