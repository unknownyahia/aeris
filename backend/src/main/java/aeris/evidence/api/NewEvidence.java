package aeris.evidence.api;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * A test as it arrives: from the form, a file, a device or the simulator. Only what a person sees may leave out the
 * source.
 */
public record NewEvidence(
        @NotNull EvidenceKind kind,
        @NotNull Place place,
        @NotNull Instant observedAt,
        UUID sourceId,
        @Valid ProtocolName protocol,
        @NotNull @Size(max = 50) List<@NotNull @Valid EvidenceValue> values,
        @Size(max = 10) List<@NotNull UUID> fileIds,
        @Size(max = 4000) String note,
        @Size(max = 200) String externalKey) {
    public NewEvidence from(UUID source) {
        return new NewEvidence(
                kind, place, observedAt, source, protocol, values, fileIds, note, externalKey);
    }

    public NewEvidence withoutKey() {
        return new NewEvidence(
                kind, place, observedAt, sourceId, protocol, values, fileIds, note, null);
    }
}
