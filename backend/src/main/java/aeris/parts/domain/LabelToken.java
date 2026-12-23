package aeris.parts.domain;

import java.security.SecureRandom;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/** The code on a sticker: 26 random characters without I, L, O and U, so nobody can guess or misread one. */
public final class LabelToken {
    private static final String SIGNS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
    private static final int LENGTH = 26;

    /** So many stand on the label in letters, for a camera that is broken or a code with a scratch. Still nobody guesses them. */
    public static final int SHORT = 16;

    private static final Pattern CODE = Pattern.compile("[" + SIGNS + "]+");
    private static final SecureRandom RANDOM = new SecureRandom();

    private LabelToken() {}

    public static String generate() {
        StringBuilder token = new StringBuilder(LENGTH);
        for (int i = 0; i < LENGTH; i++) token.append(SIGNS.charAt(RANDOM.nextInt(SIGNS.length())));
        return token.toString();
    }

    /**
     * What somebody scanned or typed: the whole address, the code in it, or the short code in letters. Whoever reads an O
     * means a zero, because there is no O. Nothing when it cannot be a label.
     */
    public static Optional<String> read(String text) {
        String code =
                text.strip()
                        .replaceFirst("[/?#]*$", "")
                        .replaceFirst("(?s)^.*/", "")
                        .replaceAll("[\\s\u2013-]+", "")
                        .toUpperCase(Locale.ROOT)
                        .replace('O', '0')
                        .replace('I', '1')
                        .replace('L', '1');
        boolean fits = code.length() == LENGTH || code.length() == SHORT;
        return fits && CODE.matcher(code).matches() ? Optional.of(code) : Optional.empty();
    }
}
