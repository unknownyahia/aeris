package aeris.parts.api;

import java.util.UUID;

/** A model of part, as it stands next to other things. */
public record PartTypeShort(UUID id, String code, String name, String category, String maker) {}
