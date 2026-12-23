package aeris.shared;

import java.util.stream.Collectors;

/** What somebody typed into a search. */
public final class SearchWords {
    private SearchWords() {}

    /** Nothing for an empty field. An Arabic keyboard types ٠١٤٢ for 0142, and no code and no number has such digits. */
    public static String of(String typed) {
        if (typed == null || typed.isBlank()) return null;
        return typed.codePoints()
                .map(c -> Character.isDigit(c) ? '0' + Character.digit(c, 10) : c)
                .mapToObj(Character::toString)
                .collect(Collectors.joining());
    }
}
