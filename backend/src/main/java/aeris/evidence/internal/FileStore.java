package aeris.evidence.internal;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * The content of the files, in one folder. AERIS gives every file a random number as its name there, so nobody who
 * uploads something can choose where it lands or how it is called.
 */
@Component
public class FileStore {
    private final Path folder;

    FileStore(@Value("${aeris.files.directory}") Path folder) {
        this.folder = folder;
    }

    /** `small` is the small version of a photo, or nothing. */
    public void write(UUID key, byte[] content, byte[] small) {
        try {
            Files.createDirectories(place(key, false).getParent());
            if (small != null) write(place(key, true), small);
            write(place(key, false), content);
        } catch (IOException problem) {
            throw new UncheckedIOException("A file could not be stored", problem);
        }
    }

    /** Written under another name first, so a half file never looks like a whole one. */
    private static void write(Path target, byte[] content) throws IOException {
        Path half = target.resolveSibling(target.getFileName() + ".part");
        try (FileChannel file =
                FileChannel.open(
                        half,
                        StandardOpenOption.CREATE,
                        StandardOpenOption.TRUNCATE_EXISTING,
                        StandardOpenOption.WRITE)) {
            ByteBuffer rest = ByteBuffer.wrap(content);
            while (rest.hasRemaining()) file.write(rest);
            file.force(true);
        }
        Files.move(half, target, StandardCopyOption.ATOMIC_MOVE);
    }

    public Optional<Path> find(UUID key, boolean small) {
        Path path = place(key, small);
        return Files.isRegularFile(path) ? Optional.of(path) : Optional.empty();
    }

    /** Works also when there is nothing any more. */
    public void remove(UUID key) {
        try {
            Files.deleteIfExists(place(key, true));
            Files.deleteIfExists(place(key, false));
        } catch (IOException problem) {
            throw new UncheckedIOException("A file could not be removed", problem);
        }
    }

    private Path place(UUID key, boolean small) {
        String name = key.toString();
        return folder.resolve(name.substring(0, 2)).resolve(small ? name + ".small" : name);
    }

    public static String fingerprint(byte[] content) {
        return HexFormat.of().formatHex(sha256().digest(content));
    }

    /** Reads the file in pieces, so a large one needs no memory. */
    public static String fingerprint(Path path) {
        MessageDigest sum = sha256();
        try (var in = new DigestInputStream(Files.newInputStream(path), sum)) {
            byte[] piece = new byte[64 * 1024];
            while (in.read(piece) >= 0) {}
        } catch (IOException problem) {
            throw new UncheckedIOException("A file could not be read", problem);
        }
        return HexFormat.of().formatHex(sum.digest());
    }

    private static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }
}
