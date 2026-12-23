package aeris.decisions.api;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

/**
 * What the form sends.
 *
 * @param assessmentId the result that the person was looking at
 * @param others an empty list says that nothing else was possible
 */
public record NewDecision(
        @NotNull Route route,
        @NotBlank @Size(min = 3, max = 4000) String reason,
        UUID assessmentId,
        @NotNull @Size(max = 6) List<@NotNull @Valid Other> others) {
    public record Other(@NotNull Route route, @NotBlank @Size(min = 3, max = 500) String whyNot) {}
}
