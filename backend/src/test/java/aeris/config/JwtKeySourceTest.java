package aeris.config;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

/** Where the backend accepts sign-in keys from. */
class JwtKeySourceTest {
    private static final String KEYS = "spring.security.oauth2.resourceserver.jwt.jwk-set-uri";

    private static MockEnvironment settings(String issuer, String keys) {
        return new MockEnvironment()
                .withProperty("spring.security.oauth2.resourceserver.jwt.issuer-uri", issuer)
                .withProperty(KEYS, keys)
                .withProperty("spring.security.oauth2.resourceserver.jwt.audiences", "aeris-api");
    }

    private static void accept(MockEnvironment settings) {
        assertNotNull(new JwtVerificationConfiguration().aerisJwtDecoder(settings));
    }

    private static void refuse(MockEnvironment settings) {
        assertThrows(
                IllegalStateException.class,
                () -> new JwtVerificationConfiguration().aerisJwtDecoder(settings));
    }

    @Test
    void anIssuerNameOnThisComputerNeedsItsOwnSwitchAndEncryptedKeys() {
        String here = "http://localhost:8380/realms/aeris";
        String safe = "https://sign-in:8443/realms/aeris/protocol/openid-connect/certs";
        refuse(settings(here, safe));
        accept(settings(here, safe).withProperty("aeris.security.issuer-on-this-computer", "true"));
        // The switch is only about the name. Keys over an open connection stay refused.
        refuse(
                settings(here, "http://localhost:8380/keys")
                        .withProperty("aeris.security.issuer-on-this-computer", "true"));
        refuse(
                settings("http://sign-in.example/realms/aeris", safe)
                        .withProperty("aeris.security.issuer-on-this-computer", "true"));
    }

    @Test
    void theInternetWayNeedsHttpsEverywhere() {
        accept(settings("https://sign-in.example/realms/aeris", "https://sign-in.example/keys"));
        refuse(settings("https://sign-in.example/realms/aeris", "http://sign-in.example/keys"));
    }
}
