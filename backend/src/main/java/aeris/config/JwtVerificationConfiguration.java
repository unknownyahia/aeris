package aeris.config;

import aeris.shared.PrivateTrust;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.file.Path;
import java.time.Duration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.web.client.RestTemplate;

/** Requires exact issuer + audience and a verified ES256 signature (128 bits of security). No secret in source. */
@Configuration
@ConditionalOnProperty(name = "aeris.security.mode", havingValue = "jwt")
public class JwtVerificationConfiguration {
    @Bean
    JwtDecoder aerisJwtDecoder(Environment env) {
        String issuer = required(env, "spring.security.oauth2.resourceserver.jwt.issuer-uri");
        String audience = required(env, "spring.security.oauth2.resourceserver.jwt.audiences");
        String jwks = required(env, "spring.security.oauth2.resourceserver.jwt.jwk-set-uri");
        boolean local =
                Boolean.parseBoolean(
                        env.getProperty("aeris.security.allow-loopback-http-idp", "false"));
        if (local && !"127.0.0.1".equals(env.getProperty("server.address", ""))) {
            throw new IllegalStateException(
                    "Loopback HTTP IdP testing requires loopback-only backend binding");
        }
        // The issuer is only a name inside the token. On one computer ("aeris start") that name is
        // a
        // plain http address of this computer. The keys always come over an encrypted connection.
        boolean issuerHere =
                Boolean.parseBoolean(
                        env.getProperty("aeris.security.issuer-on-this-computer", "false"));
        verifyIssuerUri(issuer, local || issuerHere);
        verifyIssuerUri(jwks, local);
        NimbusJwtDecoder decoder =
                NimbusJwtDecoder.withJwkSetUri(jwks)
                        .jwsAlgorithm(SignatureAlgorithm.ES256)
                        .restOperations(keyClient(env.getProperty("aeris.trust.ca-file", "")))
                        .build();
        OAuth2TokenValidator<Jwt> audienceAndExpiry =
                token -> {
                    if (token.getExpiresAt() == null
                            || token.getSubject() == null
                            || token.getSubject().isBlank()
                            || token.getAudience() == null
                            || !token.getAudience().contains(audience)) {
                        return OAuth2TokenValidatorResult.failure(
                                new OAuth2Error(
                                        "invalid_token",
                                        "Required subject, expiry or audience missing",
                                        null));
                    }
                    return OAuth2TokenValidatorResult.success();
                };
        decoder.setJwtValidator(
                new DelegatingOAuth2TokenValidator<>(
                        JwtValidators.createDefaultWithIssuer(issuer),
                        new JwtTimestampValidator(Duration.ZERO),
                        audienceAndExpiry));
        return decoder;
    }

    /**
     * Reads the public keys. Short waits, so a sign-in service that hangs cannot stop the backend. Spring wants to give
     * up RestTemplate one day, but its own reader of the keys takes nothing else yet.
     */
    @SuppressWarnings("removal")
    static RestTemplate keyClient(String caFile) {
        HttpClient.Builder client =
                HttpClient.newBuilder()
                        .connectTimeout(Duration.ofSeconds(3))
                        .followRedirects(HttpClient.Redirect.NEVER);
        if (!caFile.isBlank()) client.sslContext(PrivateTrust.from(Path.of(caFile)));
        JdkClientHttpRequestFactory requests = new JdkClientHttpRequestFactory(client.build());
        requests.setReadTimeout(Duration.ofSeconds(5));
        return new RestTemplate(requests);
    }

    private static String required(Environment env, String name) {
        String v = env.getProperty(name);
        if (v == null || v.isBlank())
            throw new IllegalStateException("JWT configuration missing: " + name);
        return v.strip();
    }

    private static void verifyIssuerUri(String value, boolean localAllowed) {
        URI uri;
        try {
            uri = URI.create(value);
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("Invalid JWT issuer/JWK URL", e);
        }
        if (uri.getUserInfo() != null || uri.getFragment() != null || uri.getHost() == null) {
            throw new IllegalStateException(
                    "JWT issuer/JWK URL must not contain credentials or fragments");
        }
        if ("https".equalsIgnoreCase(uri.getScheme())) return;
        if ("http".equalsIgnoreCase(uri.getScheme())
                && localAllowed
                && ("127.0.0.1".equals(uri.getHost())
                        || "localhost".equalsIgnoreCase(uri.getHost()))) return;
        throw new IllegalStateException(
                "JWT issuer/JWK URL must use HTTPS (explicit loopback testing excepted)");
    }
}
