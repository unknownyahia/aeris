package aeris.shared;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;

/**
 * Trust for the other parts of this AERIS (database, sign-in service). "aeris start" makes one small certificate
 * office per computer, and only what it signed is accepted. The public offices of the internet are not.
 */
public final class PrivateTrust {
    private PrivateTrust() {}

    public static SSLContext from(Path pemFile) {
        try (InputStream file = Files.newInputStream(pemFile)) {
            KeyStore store = KeyStore.getInstance(KeyStore.getDefaultType());
            store.load(null, null);
            int number = 0;
            for (Certificate one :
                    CertificateFactory.getInstance("X.509").generateCertificates(file))
                store.setCertificateEntry("aeris-" + number++, one);
            if (number == 0) throw new IllegalStateException("No certificate in " + pemFile);
            TrustManagerFactory trust =
                    TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            trust.init(store);
            SSLContext context = SSLContext.getInstance("TLS");
            context.init(null, trust.getTrustManagers(), null);
            return context;
        } catch (IOException | GeneralSecurityException problem) {
            throw new IllegalStateException("Cannot read the certificate file " + pemFile, problem);
        }
    }
}
