package aeris.parts.api;

import java.util.List;
import java.util.UUID;

/** Reads what a part is called and what it carries, for the pages. */
public interface PartNumbers {
    /** All numbers of a part: what counts now first, then what has ended. */
    List<Identifier> of(UUID part);

    /** The newest first. */
    List<ElectronicsChange> electronics(UUID part);

    /** @param part empty for a part of another organisation, together with everything but `same` */
    record Match(
            UUID part,
            String code,
            String scheme,
            String value,
            NumberStatus status,
            boolean same) {}

    /** Parts of the same model that carry this number, or one that looks nearly the same. */
    List<Match> matches(UUID type, String value);
}
