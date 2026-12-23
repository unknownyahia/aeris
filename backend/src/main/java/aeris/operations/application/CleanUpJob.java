package aeris.operations.application;

import aeris.operations.internal.NightDatabase;
import java.time.LocalDate;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/** Removes what has expired. What that is stands in the database (`remove_expired`), so nothing else can go by mistake. */
@Component
@Order(3)
public class CleanUpJob implements NightJob {
    private static final int AT_ONCE = 5_000;
    private static final int ROUNDS = 200;
    private final NightDatabase database;

    CleanUpJob(NightDatabase database) {
        this.database = database;
    }

    @Override
    public String name() {
        return "clean-up";
    }

    private record Removed(String what, int number) {}

    @Override
    public String work(LocalDate night, LocalDate lastDone) {
        Map<String, Integer> all = new TreeMap<>();
        // In small steps, so no table is locked for long.
        for (int round = 0; round < ROUNDS; round++) {
            var step =
                    database.in(jdbc ->
                            jdbc.sql("SELECT what, removed FROM remove_expired(?)")
                                    .param(AT_ONCE)
                                    .query((r, n) -> new Removed(r.getString(1), r.getInt(2)))
                                    .list());
            step.forEach(s -> all.merge(s.what(), s.number(), Integer::sum));
            if (step.stream().allMatch(s -> s.number() == 0)) break;
        }
        String said =
                all.entrySet().stream()
                        .filter(e -> e.getValue() > 0)
                        .map(e -> e.getValue() + " " + e.getKey())
                        .collect(Collectors.joining(", "));
        return said.isEmpty() ? "nothing to remove" : "removed " + said;
    }
}
