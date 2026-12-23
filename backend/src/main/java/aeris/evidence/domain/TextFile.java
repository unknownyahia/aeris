package aeris.evidence.domain;

import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

/** Reads a file as text. Testers and Excel write in different ways, and few files say which one it is. */
public final class TextFile {
    private static final Charset WINDOWS = Charset.forName("windows-1252");

    private TextFile() {}

    /** Nothing when it is no text, for example a program or a picture. */
    public static Optional<String> read(byte[] content) {
        if (content.length >= 2 && content[0] == (byte) 0xFF && content[1] == (byte) 0xFE)
            return clean(content, 2, StandardCharsets.UTF_16LE);
        if (content.length >= 2 && content[0] == (byte) 0xFE && content[1] == (byte) 0xFF)
            return clean(content, 2, StandardCharsets.UTF_16BE);
        int mark =
                content.length >= 3
                                && content[0] == (byte) 0xEF
                                && content[1] == (byte) 0xBB
                                && content[2] == (byte) 0xBF
                        ? 3
                        : 0;
        Optional<String> usual = clean(content, mark, StandardCharsets.UTF_8);
        return usual.isPresent() || mark > 0 ? usual : clean(content, 0, WINDOWS);
    }

    private static Optional<String> clean(byte[] content, int from, Charset how) {
        try {
            String text =
                    how.newDecoder()
                            .decode(ByteBuffer.wrap(content, from, content.length - from))
                            .toString();
            // Text has line ends and tabs, and no other signs that steer a machine.
            boolean odd =
                    text.chars().anyMatch(c -> (c < ' ' && "\t\n\r\f".indexOf(c) < 0) || c == 0x7F);
            return odd || text.isBlank() ? Optional.empty() : Optional.of(text);
        } catch (CharacterCodingException no) {
            return Optional.empty();
        }
    }
}
