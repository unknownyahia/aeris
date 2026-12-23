package aeris.testing;

import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;

/**
 * Speaks like ClamAV and knows one virus: the harmless one that every scanner knows for tests (EICAR). The real one is
 * asked by `aeris start --check`.
 */
public final class ScannerStandIn implements AutoCloseable {
    /** In pieces, so that no virus scanner takes away this source file. */
    public static final String EICAR =
            "X5O!P%@AP[4" + "\\PZX54(P^)7CC)7}$" + "EICAR-STANDARD-" + "ANTIVIRUS-TEST-FILE!$H+H*";

    private final ServerSocket door;
    public volatile boolean away;
    public volatile String knowledge = "Sun Dec 13 06:26:32 2026";

    public ScannerStandIn() {
        try {
            door = new ServerSocket(0, 50, InetAddress.getLoopbackAddress());
        } catch (IOException impossible) {
            throw new IllegalStateException(impossible);
        }
        Thread.ofVirtual()
                .start(() -> {
                    while (!door.isClosed())
                        try {
                            Socket line = door.accept();
                            Thread.ofVirtual().start(() -> answer(line));
                        } catch (IOException closed) {
                            return;
                        }
                });
    }

    public String address() {
        return "127.0.0.1:" + door.getLocalPort();
    }

    private void answer(Socket line) {
        try (line) {
            if (away) return;
            var in = new DataInputStream(line.getInputStream());
            var word = new StringBuilder();
            for (int c = in.read(); c > 0; c = in.read()) word.append((char) c);
            String said =
                    switch (word.toString()) {
                        case "zVERSION" -> "ClamAV 1.5.5/28210/" + knowledge;
                        case "zINSTREAM" -> look(in);
                        default -> "UNKNOWN COMMAND";
                    };
            line.getOutputStream().write((said + "\0").getBytes(StandardCharsets.US_ASCII));
        } catch (IOException gone) {
            // the caller did not wait
        }
    }

    private static String look(DataInputStream in) throws IOException {
        var content = new ByteArrayOutputStream();
        for (int n = in.readInt(); n > 0; n = in.readInt()) content.write(in.readNBytes(n));
        return content.toString(StandardCharsets.ISO_8859_1).contains(EICAR)
                ? "stream: Eicar-Test-Signature FOUND"
                : "stream: OK";
    }

    @Override
    public void close() throws IOException {
        door.close();
    }
}
