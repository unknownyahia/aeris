package aeris.assessment.web;

import aeris.assessment.api.Assessment;
import aeris.assessment.api.Health;
import aeris.assessment.api.Standings;
import aeris.assessment.capacity.CapacityAssessmentService;
import aeris.evidence.api.Corrections;
import aeris.evidence.api.Evidence;
import aeris.evidence.api.EvidenceGateway;
import aeris.evidence.api.NewEvidence;
import aeris.identity.api.Access;
import aeris.shared.Page;
import aeris.shared.web.ApiV3;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.*;

/** Adding a test, because its answer shows the new health, and the addresses under Results in openapi.yaml. */
@ApiV3
class HealthController {
    record Tested(Evidence evidence, Health health) {}

    record Correction(
            @NotBlank @Size(min = 3, max = 1000) String reason,
            @NotNull @Valid NewEvidence evidence) {}

    record Withdrawal(
            @NotBlank @Size(min = 3, max = 1000) String reason,
            @Size(max = 200) String belongsTo) {}

    record TakenBack(Evidence evidence, Evidence moved, Health health) {}

    private final Access access;
    private final EvidenceGateway gateway;
    private final Corrections corrections;
    private final CapacityAssessmentService results;
    private final Standings standings;
    private final TransactionTemplate transaction;

    HealthController(
            Access access,
            EvidenceGateway gateway,
            Corrections corrections,
            CapacityAssessmentService results,
            Standings standings,
            TransactionTemplate transaction) {
        this.access = access;
        this.gateway = gateway;
        this.corrections = corrections;
        this.results = results;
        this.standings = standings;
        this.transaction = transaction;
    }

    @PostMapping("/parts/{id}/evidence")
    @ResponseStatus(HttpStatus.CREATED)
    Tested add(
            @PathVariable @Size(max = 200) String id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody NewEvidence body) {
        return transaction.execute(status -> {
            Evidence stored = gateway.add(id, key, body);
            // A device only sends. How good the battery is, it does not learn.
            boolean device = access.current().device() != null;
            return new Tested(stored, device ? null : standings.of(stored.partId()).health());
        });
    }

    @PostMapping("/evidence/{id}/corrections")
    @ResponseStatus(HttpStatus.CREATED)
    Tested correct(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody Correction body) {
        return transaction.execute(status -> {
            Evidence right = corrections.correct(id, key, body.reason(), body.evidence());
            return new Tested(right, standings.of(right.partId()).health());
        });
    }

    @PostMapping("/evidence/{id}/withdrawal")
    @ResponseStatus(HttpStatus.CREATED)
    TakenBack withdraw(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody Withdrawal body) {
        return transaction.execute(status -> {
            var done = corrections.withdraw(id, key, body.reason(), body.belongsTo());
            return new TakenBack(
                    done.evidence(), done.moved(), standings.of(done.evidence().partId()).health());
        });
    }

    @GetMapping("/parts/{id}/assessments")
    Page<Assessment> ofPart(
            @PathVariable UUID id,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return results.ofPart(id, limit, cursor);
    }

    @GetMapping("/assessments/{id}")
    Assessment get(@PathVariable UUID id) {
        return results.get(id);
    }
}
