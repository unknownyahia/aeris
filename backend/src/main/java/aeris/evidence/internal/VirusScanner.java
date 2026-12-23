package aeris.evidence.internal;

import aeris.evidence.api.StoredFile.State;
import java.io.ByteArrayInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Asks ClamAV, which works in a container of its own (deploy/scanner). Without a scanner, or as long as it does not
 * answer, a file waits.
 */
@Component
public class VirusScanner {
    private static final Logger LOG = LoggerFactory.getLogger(VirusScanner.class);
    private static final int PIECE = 64 * 1024;
    private static final DateTimeFormatter DAY =
            DateTimeFormatter.ofPattern("EEE MMM d HH:mm:ss yyyy", Locale.ENGLISH);
    private final String host;
    private final int port;

    VirusScanner(@Value("${aeris.files.scanner:}") String address) {
        int colon = address.lastIndexOf(':');
        host = colon < 0 ? "" : address.substring(0, colon);
        port = colon < 0 ? 0 : Integer.parseInt(address.substring(colon + 1));
    }

    /** Was one set up at all? */
    public boolean exists() {
        return !host.isEmpty();
    }

    public State check(byte[] content, Duration patience) {
        return check(new ByteArrayInputStream(content), patience);
    }

    public State check(InputStream content, Duration patience) {
        if (!exists()) return State.WAITING;
        String said;
        try {
            said = ask("INSTREAM", content, patience);
        } catch (IOException away) {
            LOG.warn("The virus scanner does not answer: {}", away.toString());
            return State.WAITING;
        }
        if (said.endsWith(" OK")) return State.CLEAN;
        if (said.endsWith(" FOUND")) {
            LOG.warn("The virus check stopped a file: {}", said);
            return State.BLOCKED;
        }
        LOG.warn("The virus scanner could not check a file: {}", said);
        return State.WAITING;
    }

    /** The day of what it knows about viruses, or nothing when it does not answer. */
    public Optional<Instant> knowledge() {
        if (!exists()) return Optional.empty();
        try {
            // ClamAV 1.5.5/28210/Sun Dec 13 06:26:32 2026
            String[] said = ask("VERSION", null, Duration.ofSeconds(5)).split("/");
            return said.length < 3
                    ? Optional.empty()
                    : Optional.of(
                            LocalDateTime.parse(said[2].strip().replaceAll(" +", " "), DAY)
                                    .toInstant(ZoneOffset.UTC));
        } catch (IOException | RuntimeException away) {
            return Optional.empty();
        }
    }

    /** One question, one answer. A file goes in pieces, each with its length before it, and an empty one ends it. */
    private String ask(String word, InputStream content, Duration patience) throws IOException {
        try (Socket line = new Socket()) {
            line.connect(new InetSocketAddress(host, port), 3_000);
            line.setSoTimeout((int) patience.toMillis());
            var out = new DataOutputStream(line.getOutputStream());
            out.write(("z" + word + "\0").getBytes(StandardCharsets.US_ASCII));
            if (content != null) {
                byte[] piece = new byte[PIECE];
                for (int n = content.read(piece); n >= 0; n = content.read(piece)) {
                    out.writeInt(n);
                    out.write(piece, 0, n);
                }
                out.writeInt(0);
            }
            out.flush();
            String answer =
                    new String(line.getInputStream().readNBytes(4_096), StandardCharsets.UTF_8);
            if (answer.isEmpty()) throw new IOException("It hung up");
            return answer.replace("\0", "").strip();
        }
    }
}
