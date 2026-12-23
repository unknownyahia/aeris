package aeris.parts.api;

import aeris.identity.api.PersonShort;
import aeris.shared.typed.WebAddress;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Null;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * The facts about a battery model. Every value has a source that a person can open. What the maker does not say is
 * empty.
 *
 * @param euFields what an EU passport needs from the model. AERIS counts it, nobody sends it
 * @param changes what the model said before, the newest change first. Only when somebody asks for one model
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record BatteryModel(
        Chemistry chemistry,
        @Min(1) @Max(200) Integer cellsInSeries,
        @NotNull @Positive @Digits(integer = 5, fraction = 3) BigDecimal nominalVoltageV,
        @Positive @Digits(integer = 5, fraction = 3) BigDecimal minimumVoltageV,
        @Positive @Digits(integer = 5, fraction = 3) BigDecimal maximumVoltageV,
        @NotNull @Positive @Digits(integer = 6, fraction = 4) BigDecimal ratedCapacityAh,
        @Positive @Digits(integer = 9, fraction = 3) BigDecimal ratedEnergyWh,
        @Positive @Digits(integer = 5, fraction = 3) BigDecimal massKg,
        @Positive @Digits(integer = 7, fraction = 3) BigDecimal maximumDischargeA,
        @Positive @Max(1_000_000) Integer expectedCycles,
        @NotNull BatteryClass euBatteryClass,
        @Valid PublicFields publicFields,
        @Valid RestrictedFields restrictedFields,
        @NotNull @Size(min = 1, max = 100) List<@Valid @NotNull SourcedValue> sources,
        @Null List<Fields> euFields,
        @Null List<Change> changes) {

    public enum Chemistry {
        LIPO,
        LIHV,
        LI_ION_NMC,
        LI_ION_NCA,
        LFP,
        SEMI_SOLID,
        OTHER
    }

    public enum BatteryClass {
        UNKNOWN,
        PORTABLE,
        INDUSTRIAL,
        LMT,
        EV,
        SLI
    }

    /** What the maker wrote word for word, where, and when somebody read it. A type plate has no web address. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record SourcedValue(
            @NotBlank @Size(max = 64) String field,
            @NotBlank @Size(max = 200) String document,
            @NotBlank @Size(max = 2000) String statedAs,
            @WebAddress String url,
            @NotNull LocalDate readOn) {}

    /** Who may see a field of the EU passport (Annex XIII, points 1, 2 and 3). */
    public enum Audience {
        PUBLIC,
        LEGITIMATE_INTEREST,
        AUTHORITY
    }

    public record Fields(Audience access, int filled, int total, List<String> missing) {}

    /** `person` is empty when another organisation or AERIS itself changed it. */
    public record Change(Instant at, PersonShort person, List<Was> fields) {}

    /** `was` is empty when there was no value before, or when it does not fit in one word. */
    public record Was(String field, How how, String was) {}

    public enum How {
        ADDED,
        CHANGED,
        REMOVED
    }

    public BatteryModel with(List<Fields> euFields, List<Change> changes, boolean restricted) {
        return new BatteryModel(
                chemistry,
                cellsInSeries,
                nominalVoltageV,
                minimumVoltageV,
                maximumVoltageV,
                ratedCapacityAh,
                ratedEnergyWh,
                massKg,
                maximumDischargeA,
                expectedCycles,
                euBatteryClass,
                publicFields,
                restricted ? restrictedFields : null,
                restricted
                        ? sources
                        : sources.stream()
                                .filter(s -> !s.field().startsWith("restrictedFields."))
                                .toList(),
                euFields,
                changes);
    }
}
