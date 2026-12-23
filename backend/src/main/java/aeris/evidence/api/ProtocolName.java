package aeris.evidence.api;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** The written method that a test followed, for example CAP-TEST 1.0. */
public record ProtocolName(
        @NotBlank @Size(max = 64) String code, @NotBlank @Size(max = 32) String version) {}
