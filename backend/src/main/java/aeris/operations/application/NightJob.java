package aeris.operations.application;

import java.time.LocalDate;

/** Something that happens once a night, on one server only. */
public interface NightJob {
    /** A short name that never changes, for the table `background_job` and the logs. */
    String name();

    /**
     * Does the work and says in a few words what was done. It must be possible to run it twice.
     *
     * @param lastDone the last night that was finished, or nothing before the first one
     */
    String work(LocalDate night, LocalDate lastDone);
}
