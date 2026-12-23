package aeris.parts.api;

import java.util.UUID;

/** The maker's capacity of a model is new or was corrected. Results that were calculated with the old one are out of date. */
public record RatedCapacityChanged(UUID typeId) {}
