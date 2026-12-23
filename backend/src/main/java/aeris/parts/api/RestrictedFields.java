package aeris.parts.api;

import aeris.shared.typed.Text;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/** Facts for people who own, repair or recycle such a battery (docs/battery-passport-fields.md, part 2). */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record RestrictedFields(
        @Valid Composition detailedComposition,
        @Size(min = 1, max = 50) List<@Valid @NotNull SparePart> spareParts,
        @Valid Dismantling dismantling,
        @Text @Size(max = 4000) String safetyMeasures) {

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Composition(
            @Text @Size(max = 400) String cathode,
            @Text @Size(max = 400) String anode,
            @Text @Size(max = 400) String electrolyte) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record SparePart(
            @NotBlank @Size(max = 200) String name,
            @Text @Size(max = 120) String number,
            @Text @Size(max = 200) String supplier,
            @Text @Size(max = 400) String contact) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Dismantling(
            @Text @Size(max = 400) String fasteners,
            @Text @Size(max = 400) String tools,
            @Min(1) @Max(100_000) Integer cellCount,
            @Text @Size(max = 400) String layout,
            @Text @Size(max = 2000) String warnings) {}
}
