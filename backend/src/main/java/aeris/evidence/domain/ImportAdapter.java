package aeris.evidence.domain;

import aeris.evidence.api.EvidenceValue;
import aeris.evidence.api.Import.Reading;
import aeris.shared.Refusal.Mistake;
import java.time.Instant;
import java.util.List;

/**
 * Knows one kind of file. The files of another tester need one more class like {@link BenchCsv} and its name in {@code
 * ImportLook}, and nothing else: what a row means for AERIS is the same for every file.
 */
public interface ImportAdapter {
    /** Stays with every import, so somebody can still read in ten years how a value came in. */
    String name();

    /** Goes up when the same file would be read in another way. */
    String version();

    /**
     * One row. With mistakes, only what could be read is there. Without a day and without mistakes, it only names a battery.
     *
     * @param number the row as Excel counts
     * @param battery what stands there for the battery
     * @param text what somebody sees who looks for this row
     */
    record Line(
            int number,
            String battery,
            Instant testedAt,
            List<EvidenceValue> values,
            String note,
            String text,
            List<Mistake> mistakes) {}

    /**
     * @param ignored names in the headline that AERIS does not know, so nobody believes that they were read
     * @param how what the file said itself, or a person where it did not
     * @param onlyBatteries a list of batteries, and no test in it
     */
    record Content(List<Line> lines, List<String> ignored, Reading how, boolean onlyBatteries) {}

    /**
     * Refuses a file that it cannot read. When something in it can mean two things, and `how` does not say which, the refusal
     * has one question for each: timeZone, decimal or dates.
     */
    Content read(String text, Reading how);
}
