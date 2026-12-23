package aeris.parts.api;

import aeris.shared.typed.Text;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;

/** Facts about one battery that do not come from a test. What nobody knows is empty. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record BatteryUnit(
        @Pattern(
                        regexp = "\\d{4}-(0[1-9]|1[0-2])",
                        message = "must be a year and a month, for example 2025-03")
                String manufacturedMonth,
        @Text @Size(max = 200) String manufacturedPlace,
        @Text @Size(max = 128) String batchCode,
        LocalDate firstUsedOn,
        EuStatus euStatus) {
    /** The words of the EU Batteries Regulation. */
    public enum EuStatus {
        ORIGINAL,
        REPURPOSED,
        REUSED,
        REMANUFACTURED,
        WASTE
    }
}
