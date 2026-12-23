package aeris.views.web;

import aeris.shared.web.ApiV3;
import aeris.views.application.ReportViews;
import aeris.views.application.ReportViews.Numbers;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;

/** The address /reports/numbers in openapi.yaml. */
@ApiV3
class ReportController {
    private final ReportViews reports;

    ReportController(ReportViews reports) {
        this.reports = reports;
    }

    @GetMapping("/reports/numbers")
    Numbers numbers(@RequestParam(required = false) @Min(2000) @Max(2100) Integer year) {
        return reports.numbers(year);
    }
}
