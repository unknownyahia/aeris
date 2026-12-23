package aeris.testing;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.ECDSASigner;
import com.nimbusds.jose.jwk.Curve;
import com.nimbusds.jose.jwk.ECKey;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.gen.ECKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.Map;
import org.springframework.test.context.DynamicPropertyRegistry;

/** Stands in for Keycloak: real signed tokens and a real address for the public key. The key lives only in memory. */
public final class SignInService {
    private static final ECKey KEY;
    public static final String ISSUER;
    public static final String AUDIENCE = "aeris-test";

    static {
        try {
            KEY = new ECKeyGenerator(Curve.P_256).keyID("only-in-this-test").generate();
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            ISSUER = "http://127.0.0.1:" + server.getAddress().getPort();
            byte[] keys = new JWKSet(KEY.toPublicJWK()).toString().getBytes(StandardCharsets.UTF_8);
            server.createContext(
                    "/keys",
                    exchange -> {
                        exchange.getResponseHeaders().set("Content-Type", "application/json");
                        exchange.sendResponseHeaders(200, keys.length);
                        try (var body = exchange.getResponseBody()) {
                            body.write(keys);
                        }
                    });
            server.start(); // ends with the test program
        } catch (Exception problem) {
            throw new ExceptionInInitializerError(problem);
        }
    }

    private SignInService() {}

    public static void settings(DynamicPropertyRegistry registry) {
        String jwt = "spring.security.oauth2.resourceserver.jwt.";
        registry.add(jwt + "issuer-uri", () -> ISSUER);
        registry.add(jwt + "jwk-set-uri", () -> ISSUER + "/keys");
        registry.add(jwt + "audiences", () -> AUDIENCE);
    }

    /** What Keycloak says about an account: who it is, and nothing about rights. */
    public static String token(String subject, String name, String email) {
        return token(Map.of("sub", subject, "name", name, "email", email));
    }

    public static String token(Map<String, ?> claims) {
        try {
            var set =
                    new JWTClaimsSet.Builder()
                            .issuer(ISSUER)
                            .audience(List.of(AUDIENCE))
                            .issueTime(Date.from(Instant.now()))
                            .expirationTime(Date.from(Instant.now().plusSeconds(300)));
            claims.forEach(set::claim);
            var token =
                    new SignedJWT(
                            new JWSHeader.Builder(JWSAlgorithm.ES256).keyID(KEY.getKeyID()).build(),
                            set.build());
            token.sign(new ECDSASigner(KEY));
            return token.serialize();
        } catch (com.nimbusds.jose.JOSEException problem) {
            throw new IllegalStateException(problem);
        }
    }
}
