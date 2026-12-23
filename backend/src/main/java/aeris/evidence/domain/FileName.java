package aeris.evidence.domain;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * The name under which people find a file again. It is only shown and never used as an address. The ending always tells
 * what is really inside, so nobody opens a program that calls itself a photo.
 */
public final class FileName {
    private static final int LONGEST = 120;

    /** Signs that no computer allows in a name, and invisible ones that make "gpj.exe" look like "exe.jpg". */
    private static final Pattern ODD =
            Pattern.compile("[\\p{Cntrl}\\p{Cf}\\p{Co}\\p{Cn}<>:\"|?*]+");

    private static final Set<String> KNOWN =
            Arrays.stream(FileType.values())
                    .flatMap(t -> t.endings().stream())
                    .collect(Collectors.toSet());

    private FileName() {}

    public static String of(String given, FileType type) {
        String name = Normalizer.normalize(given, Normalizer.Form.NFC);
        name = name.substring(Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\')) + 1);
        name = ODD.matcher(name).replaceAll(" ").replaceAll("\\s+", " ").strip();
        int dot = name.lastIndexOf('.');
        String ending = dot < 0 ? "" : name.substring(dot + 1).toLowerCase();
        if (type.endings().contains(ending)) name = name.substring(0, dot);
        else {
            if (KNOWN.contains(ending) || ending.equals("heic")) name = name.substring(0, dot);
            ending = type.endings().getFirst();
        }
        name = name.replaceAll("^[. ]+|[. ]+$", "");
        if (name.isEmpty()) name = type.isPhoto() ? "photo" : "file";
        if (name.codePointCount(0, name.length()) > LONGEST)
            name = name.substring(0, name.offsetByCodePoints(0, LONGEST)).strip();
        return name + "." + ending;
    }
}
