package aeris.parts.api;

import aeris.shared.typed.Percent;
import aeris.shared.typed.Temperature;
import aeris.shared.typed.Text;
import aeris.shared.typed.WebAddress;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;

/**
 * Facts of the EU passport that everybody may read (docs/battery-passport-fields.md, part 1). They are stored as they are,
 * so every name here is also a name in the database and in the API.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record PublicFields(
        @Valid Manufacturer manufacturer,
        @Size(min = 1, max = 50) List<@Valid @NotNull Substance> hazardousSubstances,
        @Text @Size(max = 200) String extinguishingAgent,
        @Size(min = 1, max = 50) List<@NotBlank @Size(max = 120) String> criticalRawMaterials,
        @Size(min = 1, max = 50) List<@Valid @NotNull Substance> materialComposition,
        @Valid CarbonFootprint carbonFootprint,
        @Valid RecycledContent recycledContent,
        @Percent BigDecimal renewableContentPercent,
        @Valid Range voltageTemperatureRange,
        @Valid Power originalPower,
        @Text @Size(max = 400) String cycleLifeReferenceTest,
        @Percent BigDecimal exhaustionThresholdPercent,
        @Valid Storage storageTemperature,
        @Text @Size(max = 400) String warranty,
        @Valid Efficiency roundTripEfficiency,
        @Valid Resistance internalResistance,
        @Text @Size(max = 200) String cycleLifeCRate,
        @Size(min = 1, max = 3) List<@NotNull Marking> markings,
        @WebAddress String wasteUrl) {

    /** Nobody has said anything about the model. */
    public static final PublicFields NOTHING =
            new PublicFields(
                    null, null, null, null, null, null, null, null, null, null, null, null, null,
                    null, null, null, null, null, null);

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Manufacturer(
            @NotBlank @Size(max = 160) String name,
            @NotBlank @Size(max = 400) String address,
            @WebAddress String url,
            @Email @Size(max = 254) String email) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Substance(
            @NotBlank @Size(max = 200) String name,
            @Pattern(
                            regexp = "\\d{2,7}-\\d{2}-\\d",
                            message = "a CAS number looks like this: 7440-48-4")
                    String casNumber,
            @Percent BigDecimal sharePercent) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record CarbonFootprint(
            @NotNull @PositiveOrZero @Digits(integer = 7, fraction = 3) BigDecimal kgCo2ePerKwh,
            @Text @Size(max = 40) String performanceClass,
            @WebAddress String studyUrl) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record RecycledContent(
            @Percent BigDecimal cobaltPercent,
            @Percent BigDecimal lithiumPercent,
            @Percent BigDecimal nickelPercent,
            @Percent BigDecimal leadPercent) {}

    public record Range(
            @NotNull @Temperature BigDecimal minimumC, @NotNull @Temperature BigDecimal maximumC) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Power(
            @NotNull @Positive @DecimalMax("10000000") @Digits(integer = 8, fraction = 1)
                    BigDecimal watts,
            @Text @Size(max = 400) String limits,
            @Text @Size(max = 200) String temperatureRange) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Storage(
            @NotNull @Temperature BigDecimal minimumC,
            @NotNull @Temperature BigDecimal maximumC,
            @Text @Size(max = 400) String referenceTest) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Efficiency(
            @NotNull @Percent BigDecimal initialPercent, @Percent BigDecimal halfLifePercent) {}

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Resistance(
            @Positive @Digits(integer = 6, fraction = 4) BigDecimal cellMilliohm,
            @Positive @Digits(integer = 6, fraction = 4) BigDecimal packMilliohm) {}

    public enum Marking {
        SEPARATE_COLLECTION,
        CADMIUM,
        LEAD
    }
}
