package aeris.parts.api;

import java.util.UUID;

/** A part, as it stands next to other things. */
public record PartShort(
        UUID id, String code, String serialNumber, String typeName, String category) {}
