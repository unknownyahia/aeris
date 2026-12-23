package aeris.decisions.web;

import aeris.decisions.api.Decision;
import aeris.decisions.api.NewDecision;
import aeris.decisions.api.Opinion;
import aeris.decisions.api.Outcome;
import aeris.decisions.api.Outcome.Money;
import aeris.decisions.api.Route;
import aeris.decisions.application.DecisionService;
import aeris.decisions.application.DecisionTable;
import aeris.shared.Page;
import aeris.shared.typed.Text;
import aeris.shared.web.ApiV3;
import aeris.shared.web.TableFile;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/** The addresses under Decisions in openapi.yaml. */
@ApiV3
class DecisionController {

    record Items<T>(List<T> items) {}

    record MoneyBody(
            @NotNull @Digits(integer = 12, fraction = 2) BigDecimal amount,
            @NotNull
                    @Pattern(
                            regexp = "[A-Z]{3}",
                            message = "Three capital letters, for example QAR")
                    String currency) {
        private Money money() {
            return new Money(amount, currency);
        }
    }

    record OutcomeBody(
            @NotNull Outcome.How outcome,
            @Text @Size(max = 4000) String note,
            @Valid MoneyBody moneySaved) {}

    record OpinionBody(@NotBlank @Size(min = 3, max = 2000) String opinion, Route route) {}

    private final DecisionService decisions;
    private final DecisionTable table;

    DecisionController(DecisionService decisions, DecisionTable table) {
        this.decisions = decisions;
        this.table = table;
    }

    @GetMapping("/parts/{id}/decisions")
    Items<Decision> about(@PathVariable UUID id) {
        return new Items<>(decisions.about(id));
    }

    @PostMapping("/parts/{id}/decisions")
    @ResponseStatus(HttpStatus.CREATED)
    Decision decide(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody NewDecision body) {
        return decisions.decide(id, key, body);
    }

    @GetMapping("/parts/{id}/precedents")
    Items<Decision> alike(@PathVariable UUID id) {
        return new Items<>(decisions.alike(id));
    }

    @GetMapping("/decisions/{id}")
    Decision get(@PathVariable UUID id) {
        return decisions.get(id);
    }

    @PostMapping("/decisions/{id}/outcomes")
    @ResponseStatus(HttpStatus.CREATED)
    Outcome outcome(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody OutcomeBody body) {
        return decisions.record(
                id,
                key,
                body.outcome(),
                body.note(),
                body.moneySaved() == null ? null : body.moneySaved().money());
    }

    @PostMapping("/decisions/{id}/opinions")
    @ResponseStatus(HttpStatus.CREATED)
    Opinion opinion(
            @PathVariable UUID id,
            @RequestHeader("Idempotency-Key") String key,
            @Valid @RequestBody OpinionBody body) {
        return decisions.disagree(id, key, body.opinion(), body.route());
    }

    @GetMapping("/decisions")
    Page<Decision> all(
            @RequestParam(required = false) @Min(2000) @Max(2100) Integer year,
            @RequestParam(required = false) Route route,
            @RequestParam(defaultValue = "50") @Min(1) @Max(200) int limit,
            @RequestParam(required = false) @Size(max = 500) String cursor) {
        return decisions.all(year, route, limit, cursor);
    }

    /** The same list as a table for Excel, always complete. */
    @GetMapping(path = "/decisions", headers = "Accept=" + TableFile.CSV)
    ResponseEntity<String> table(
            @RequestParam(required = false) @Min(2000) @Max(2100) Integer year,
            @RequestParam(required = false) Route route) {
        return TableFile.of(
                "decisions" + (year == null ? "" : "-" + year) + ".csv", table.of(year, route));
    }
}
