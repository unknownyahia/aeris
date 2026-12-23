package aeris.evidence.api;

import aeris.identity.api.PersonShort;
import aeris.shared.ErrorCode;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * A file with many tests.
 *
 * @param source nothing for a list of batteries, which has no tests
 * @param batteries how many batteries the new tests are about
 * @param onlyBatteries a list of batteries and not of tests, only said when somebody asks for this one import
 * @param ignored names in the headline that AERIS does not know
 * @param unknown batteries that AERIS does not know, only in a preview
 * @param rows one page of them, and only when somebody asks for this one import
 */
public record Import(
        UUID id,
        Status status,
        UUID fileId,
        String fileName,
        Evidence.SourceShort source,
        ProtocolName protocol,
        String adapter,
        String adapterVersion,
        Reading reading,
        int read,
        int added,
        int known,
        int refused,
        int batteries,
        boolean onlyBatteries,
        List<String> ignored,
        List<Unknown> unknown,
        List<Row> rows,
        String next,
        Instant startedAt,
        PersonShort startedBy,
        Instant finishedAt,
        PersonShort finishedBy,
        TakenBack takenBack) {
    public enum Status {
        PREVIEW,
        DONE,
        TAKEN_BACK
    }

    /** In a preview, ADD means that it would be added. Afterwards it means that it was. */
    public enum Result {
        ADD,
        KNOWN,
        REFUSED
    }

    /** The sign before the part behind the whole number. */
    public enum Decimal {
        DOT,
        COMMA
    }

    /** What stands first in 07/12/2026. */
    public enum Dates {
        DAY_FIRST,
        MONTH_FIRST
    }

    /**
     * How the file has to be read, where it does not say so itself.
     *
     * @param timeZone whose clock it was, for times that do not say it
     * @param uncertaintyAh how exact the tester is, for rows that do not say it
     */
    public record Reading(
            ZoneId timeZone, Decimal decimal, Dates dates, BigDecimal uncertaintyAh) {}

    /** @param similar batteries with nearly the same number, so nobody registers one for a second time */
    public record Unknown(String number, int rows, List<Battery> similar) {}

    public record Battery(UUID id, String code) {}

    /**
     * @param row as Excel counts
     * @param text what stands there for the battery
     * @param retentionPercent the capacity as a share of a new battery, when the model says how much that is
     * @param evidenceId the test from this row, or the one that is known already
     * @param code only for a row that is refused
     */
    public record Row(
            int row,
            Result result,
            String text,
            Battery part,
            Instant observedAt,
            List<EvidenceValue> values,
            BigDecimal retentionPercent,
            Set<Warning> warnings,
            String note,
            UUID evidenceId,
            ErrorCode code,
            String detail) {}

    /** @param kept tests that stay, because a person had judged them before */
    public record TakenBack(Instant at, PersonShort person, String reason, int kept) {}
}
