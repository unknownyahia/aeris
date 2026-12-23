package aeris.evidence.domain;

import java.time.LocalDate;
import java.util.UUID;

/** Where a value comes from. `own` means that it belongs to the organisation that is asking. */
public record Source(
        UUID id, Kind kind, String name, LocalDate calibratedUntil, boolean active, boolean own) {
    /** For a test from the time when the device was still in use. */
    public Source switchedOn() {
        return new Source(id, kind, name, calibratedUntil, true, own);
    }

    public enum Kind {
        BENCH_TESTER,
        PERSON,
        LOG_FILE,
        LIVE_LINK,
        SIMULATOR
    }
}
