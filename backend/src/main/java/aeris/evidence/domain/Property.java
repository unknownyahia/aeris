package aeris.evidence.domain;

import java.math.BigDecimal;

/** A kind of value that AERIS knows, with its unit and the limits of what is possible at all. */
public record Property(
        String code,
        String name,
        String unit,
        BigDecimal minimum,
        BigDecimal maximum,
        String category) {}
