package aeris.shared;

import java.util.ArrayList;
import java.util.List;

/** Cuts a long list into short ones, so no single question to the database gets too long. */
public final class Portions {
    private Portions() {}

    public static <T> List<List<T>> of(List<T> all, int most) {
        List<List<T>> portions = new ArrayList<>();
        for (int from = 0; from < all.size(); from += most)
            portions.add(all.subList(from, Math.min(all.size(), from + most)));
        return portions;
    }
}
