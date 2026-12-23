package aeris.evidence.api;

import aeris.identity.api.OrganisationShort;
import aeris.identity.api.PersonShort;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** A test as it is stored. It never changes: a mistake is corrected by a new one, and both stay. */
public record Evidence(
        UUID id,
        UUID partId,
        EvidenceKind kind,
        Basis basis,
        Place place,
        Instant observedAt,
        Instant recordedAt,
        UUID droneId,
        SourceShort source,
        ProtocolName protocol,
        List<EvidenceValue> values,
        List<StoredFile> files,
        String note,
        List<Warning> warnings,
        FromFile fromFile,
        UUID corrects,
        UUID correctedBy,
        String correctionReason,
        Withdrawal withdrawn,
        OrganisationShort organisation,
        PersonShort person) {
    public record SourceShort(UUID id, String name, String kind) {}

    /** The row in which it stood. Only the organisation that loaded the file sees this. */
    public record FromFile(UUID importId, String fileName, int row) {}

    /**
     * The test should never have been here. It stays readable and no longer counts.
     *
     * @param movedTo the battery where it belongs, if somebody knew and the reader may see it
     */
    public record Withdrawal(String reason, Instant at, PersonShort person, Battery movedTo) {}

    public record Battery(UUID id, String code) {}
}
