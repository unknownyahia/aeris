package aeris.decisions.api;

import aeris.identity.api.PersonShort;
import aeris.identity.api.Role;

/** Somebody who may solve a to-do. */
public record Colleague(PersonShort person, Role role) {}
