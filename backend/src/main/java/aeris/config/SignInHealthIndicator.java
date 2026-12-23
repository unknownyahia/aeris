package aeris.config;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.HealthIndicator;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientException;

/**
 * Can AERIS check who somebody is? It needs the public keys of the sign-in service for that. The answer counts for half a
 * minute, so looking often costs nothing.
 */
@Component("signIn")
class SignInHealthIndicator implements HealthIndicator {
    private static final Duration COUNTS = Duration.ofSeconds(30);
    private final Environment env;
    private final Clock clock;
    private Health last;
    private Instant asked = Instant.MIN;

    SignInHealthIndicator(Environment env, Clock clock) {
        this.env = env;
        this.clock = clock;
    }

    @Override
    public synchronized Health health() {
        String keys = env.getProperty("spring.security.oauth2.resourceserver.jwt.jwk-set-uri", "");
        if (keys.isBlank()) return Health.up().build(); // a closed backend, nobody can sign in
        Instant now = clock.instant();
        if (last == null || asked.isBefore(now.minus(COUNTS))) {
            asked = now;
            last = ask(keys) ? Health.up().build() : Health.down().build();
        }
        return last;
    }

    private boolean ask(String keys) {
        try {
            String answer =
                    JwtVerificationConfiguration.keyClient(
                                    env.getProperty("aeris.trust.ca-file", ""))
                            .getForObject(keys, String.class);
            return answer != null && answer.contains("keys");
        } catch (RestClientException problem) {
            return false;
        }
    }
}
