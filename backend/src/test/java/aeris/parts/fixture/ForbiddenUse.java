package aeris.parts.fixture;

import aeris.assessment.api.Health;

/** A mistake on purpose: parts must know nothing about health. ModuleWallsTest has to find it. */
public class ForbiddenUse {
    public Health health;
}
