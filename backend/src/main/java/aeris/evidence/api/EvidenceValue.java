package aeris.evidence.api;

import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;

/** One number of a test, always with its unit. `uncertainty` is plus or minus, in the same unit. */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record EvidenceValue(
        @NotBlank @Size(max = 64) String property,
        @NotNull BigDecimal value,
        @NotBlank @Size(max = 16) String unit,
        @DecimalMin("0") BigDecimal uncertainty) {}
