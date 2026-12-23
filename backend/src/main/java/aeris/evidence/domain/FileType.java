package aeris.evidence.domain;

import java.util.List;
import java.util.Optional;
import tools.jackson.core.JacksonException;
import tools.jackson.core.JsonParser;
import tools.jackson.databind.ObjectMapper;

/** The kinds of files that AERIS takes. What stands inside decides, and never the name. */
public enum FileType {
    JPEG("image/jpeg", "jpg", "jpeg"),
    PNG("image/png", "png"),
    WEBP("image/webp", "webp"),
    PDF("application/pdf", "pdf"),
    CSV("text/csv", "csv", "txt", "tsv", "log"),
    JSON("application/json", "json");

    private static final ObjectMapper READER = new ObjectMapper();
    private final String mediaType;

    /** The endings that a name may have. The first one is the usual one. */
    private final List<String> endings;

    FileType(String mediaType, String... endings) {
        this.mediaType = mediaType;
        this.endings = List.of(endings);
    }

    public String mediaType() {
        return mediaType;
    }

    public List<String> endings() {
        return endings;
    }

    public boolean isPhoto() {
        return this == JPEG || this == PNG || this == WEBP;
    }

    /** Nothing when AERIS does not take such a file: a program, a web page, a drawing with scripts, an archive. */
    public static Optional<FileType> of(byte[] content) {
        if (begins(content, 0, 0xFF, 0xD8, 0xFF)) return Optional.of(JPEG);
        if (begins(content, 0, 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'))
            return Optional.of(PNG);
        if (begins(content, 0, 'R', 'I', 'F', 'F') && begins(content, 8, 'W', 'E', 'B', 'P'))
            return Optional.of(WEBP);
        if (begins(content, 0, '%', 'P', 'D', 'F', '-')) return Optional.of(PDF);
        return TextFile.read(content).flatMap(FileType::ofText);
    }

    private static Optional<FileType> ofText(String text) {
        String inside = text.strip();
        if (inside.startsWith("{") || inside.startsWith("[")) {
            // Word by word, because the whole tree would need ten times the memory of the file.
            try (JsonParser words = READER.createParser(inside)) {
                while (words.nextToken() != null) {}
                return Optional.of(JSON);
            } catch (JacksonException noJson) {
                return Optional.empty();
            }
        }
        // A web page or a drawing. Everything else that is a table has at least one line with two
        // cells.
        if (inside.startsWith("<")) return Optional.empty();
        return inside.lines()
                        .limit(50)
                        .anyMatch(line -> line.matches(".*[^,;\\t][,;\\t].*|[,;\\t].*[^,;\\t].*"))
                ? Optional.of(CSV)
                : Optional.empty();
    }

    private static boolean begins(byte[] content, int at, int... bytes) {
        if (content.length < at + bytes.length) return false;
        for (int i = 0; i < bytes.length; i++)
            if ((content[at + i] & 0xFF) != bytes[i]) return false;
        return true;
    }
}
