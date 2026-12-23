package aeris.testing;

import aeris.identity.api.Actor;
import aeris.identity.api.ActorScope;
import aeris.identity.api.Role;
import java.util.List;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * Tests that call a service directly have no web request, so nobody would be asking. Here, the owner of the demo
 * organisation asks for them. Tests of the API switch this off, so nothing can hide behind it.
 */
@Configuration
@ConditionalOnProperty(
        name = "aeris.test.default-actor",
        havingValue = "true",
        matchIfMissing = true)
public class TestActors {
    public static final UUID ORGANISATION = UUID.fromString("0a000000-0000-7000-8000-000000000001");
    public static final UUID OWNER = UUID.fromString("0a000000-0000-7000-8000-0000000000a1");
    public static final Actor KHALID = khalid(Role.OWNER);

    public static Actor khalid(Role role) {
        return new Actor(
                OWNER,
                "demo",
                "0a000000-0000-4000-8000-0000000000a1",
                "Khalid Al-Marri",
                null,
                ORGANISATION,
                role,
                List.of(new Actor.Membership(ORGANISATION, "Doha Agri Drones", role)));
    }

    @Bean
    @Primary
    ActorScope actorScopeWithDefault(JdbcClient jdbc) {
        return new ActorScope(jdbc) {
            @Override
            public Actor current() {
                Actor actor = super.current();
                return actor == Actor.NOBODY ? KHALID : actor;
            }
        };
    }
}
