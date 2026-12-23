package aeris.decisions.application;

import aeris.decisions.api.Decision;
import aeris.decisions.api.Outcome;
import aeris.decisions.api.Route;
import aeris.identity.api.Access;
import aeris.identity.api.Permission;
import aeris.shared.Csv;
import aeris.shared.Days;
import aeris.shared.Page;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;

/** All decisions with their outcomes as a table for Excel. */
@Service
public class DecisionTable {
    private static final int AT_ONCE = 200;
    private static final Map<Route, String> ROUTES =
            Map.of(
                    Route.KEEP, "Keep using",
                    Route.TEST_AGAIN, "Test again",
                    Route.REUSE, "Reuse elsewhere",
                    Route.REPAIR, "Repair",
                    Route.REFURBISH, "Refurbish",
                    Route.HARVEST, "Use for spares",
                    Route.RECYCLE, "Recycle");
    private static final Map<Outcome.How, String> OUTCOMES =
            Map.of(
                    Outcome.How.AS_EXPECTED, "As expected",
                    Outcome.How.BETTER, "Better",
                    Outcome.How.WORSE, "Worse",
                    Outcome.How.FAILED_IN_USE, "Failed in use",
                    Outcome.How.NOT_CARRIED_OUT, "Not carried out");

    private final Access access;
    private final DecisionService decisions;

    DecisionTable(Access access, DecisionService decisions) {
        this.access = access;
        this.decisions = decisions;
    }

    public String of(Integer year, Route route) {
        access.require(Permission.EXPORT);
        Csv table =
                new Csv()
                        .row(
                                "Decided on",
                                "Battery",
                                "Serial number",
                                "Model",
                                "Decision",
                                "Reason",
                                "What else was possible",
                                "Capacity left in %",
                                "Plus or minus in points",
                                "Simulated",
                                "Tested on",
                                "Decided by",
                                "How it turned out",
                                "Said on",
                                "Note",
                                "Money saved",
                                "Currency");
        Page<Decision> page = null;
        do {
            page = decisions.all(year, route, AT_ONCE, page == null ? null : page.next());
            page.items().forEach(d -> table.row(line(d)));
        } while (page.next() != null);
        return table.toString();
    }

    private static Object[] line(Decision d) {
        var health = d.health();
        Outcome last = d.outcomes().isEmpty() ? null : d.outcomes().getLast();
        return new Object[] {
            Days.of(d.decidedAt()),
            d.part().code(),
            d.part().serialNumber(),
            d.part().typeName(),
            ROUTES.get(d.route()),
            d.reason(),
            d.others() == null
                    ? null
                    : d.others().stream()
                            .map(o -> ROUTES.get(o.route()) + ": " + o.whyNot())
                            .collect(Collectors.joining("\n")),
            health == null ? null : health.retentionPercent(),
            health == null ? null : health.uncertaintyPercent(),
            health == null ? null : health.simulated() ? "yes" : "no",
            health == null || health.measuredAt() == null ? null : Days.of(health.measuredAt()),
            d.person() == null ? null : d.person().name(),
            last == null ? null : OUTCOMES.get(last.outcome()),
            last == null ? null : Days.of(last.recordedAt()),
            last == null ? null : last.note(),
            last == null || last.moneySaved() == null ? null : last.moneySaved().amount(),
            last == null || last.moneySaved() == null ? null : last.moneySaved().currency()
        };
    }
}
