package aeris.operations.application;

import aeris.operations.internal.NightDatabase;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/**
 * Checks one thirtieth of all histories, so every history is checked once a month. Nights that were missed are made up
 * for, and the first night checks everything. It only looks: a broken history goes into `history_alarm` and into the
 * log, and a person decides what to do.
 */
@Component
@Order(2)
public class HistoryCheckJob implements NightJob {
    private static final Logger LOG = LoggerFactory.getLogger(HistoryCheckJob.class);
    static final int NIGHTS = 30;
    private final NightDatabase database;

    HistoryCheckJob(NightDatabase database) {
        this.database = database;
    }

    @Override
    public String name() {
        return "history-check";
    }

    @Override
    public String work(LocalDate night, LocalDate lastDone) {
        Integer[] slices = slices(night, lastDone);
        List<UUID> histories =
                database.in(jdbc ->
                        jdbc.sql("SELECT history_slice(s, ?) FROM unnest(?::int[]) s")
                                .params(NIGHTS, slices)
                                .query(UUID.class)
                                .list());
        int broken = 0;
        for (UUID history : histories) if (check(history)) broken++;
        return histories.size() + " histories checked, " + broken + " with a problem";
    }

    /** The parts that are due: one for this night, and one for every night that was missed. */
    static Integer[] slices(LocalDate night, LocalDate lastDone) {
        LocalDate first = night.minusDays(NIGHTS - 1L);
        if (lastDone != null && lastDone.isAfter(first)) first = lastDone.plusDays(1);
        if (first.isAfter(night)) first = night;
        return first.datesUntil(night.plusDays(1))
                .map(day -> (int) Math.floorMod(day.toEpochDay(), (long) NIGHTS))
                .toArray(Integer[]::new);
    }

    /** Returns whether something is wrong. The same problem is written down only once. */
    private boolean check(UUID history) {
        List<String> found =
                database.in(jdbc -> {
                    List<String> problems =
                            jdbc.sql(
                                            "SELECT 'record ' || position_in_chain || ' (' || table_name || '): ' || problem FROM check_history(?)")
                                    .param(history)
                                    .query(String.class)
                                    .list();
                    if (!problems.isEmpty())
                        jdbc.sql(
                                        """
                                        INSERT INTO history_alarm (asset_id, position, table_name, record_id, problem)
                                        SELECT ?, position_in_chain, table_name, record_id, problem FROM check_history(?) ON CONFLICT DO NOTHING
                                        """)
                                .params(history, history)
                                .update();
                    return problems;
                });
        if (found.isEmpty()) return false;
        LOG.error(
                "The history of {} was changed outside AERIS: {}. See docs/protected-history.md",
                history,
                found);
        return true;
    }
}
