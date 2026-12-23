package aeris.config;

import aeris.identity.internal.WhoIsAskingFilter;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.web.ProblemWriter;
import jakarta.servlet.DispatcherType;
import org.springframework.boot.security.autoconfigure.actuate.web.servlet.EndpointRequest;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.firewall.RequestRejectedHandler;
import org.springframework.security.web.header.writers.CrossOriginResourcePolicyHeaderWriter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;

/**
 * Every address needs a signed token of the sign-in service. Without the setting aeris.security.mode=jwt nothing is
 * open at all, so a forgotten setting closes the door and never opens it.
 */
@Configuration
public class BackendHttpSecurityConfiguration {
    /** Spring looks at an address before anybody else does. One with signs that no address has does not exist. */
    @Bean
    RequestRejectedHandler strangeAddresses(ProblemWriter problems) {
        return (request, response, why) ->
                problems.write(request, response, Refusal.notFound("This address"));
    }

    @Bean
    SecurityFilterChain aerisHttpSecurity(
            HttpSecurity http, Environment env, WhoIsAskingFilter who, ProblemWriter problems)
            throws Exception {
        String mode = env.getProperty("aeris.security.mode", "closed");
        if (!mode.equals("jwt") && !mode.equals("closed"))
            throw new IllegalStateException("aeris.security.mode is either jwt or closed");
        AuthenticationEntryPoint signIn =
                (request, response, problem) ->
                        problems.write(
                                request,
                                response,
                                Refusal.of(
                                        ErrorCode.SIGN_IN_REQUIRED,
                                        "Sign in first. An old sign-in ends after a while."));
        AccessDeniedHandler refused =
                (request, response, problem) ->
                        problems.write(
                                request,
                                response,
                                Refusal.of(
                                        ErrorCode.PERMISSION_MISSING,
                                        "This is not open to anyone."));
        http.csrf(
                        AbstractHttpConfigurer
                                ::disable) // no cookies here, the website's server guards its own
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                // The backend answers programs with data. If a browser opens an answer, nothing
                // runs.
                .headers(h ->
                        h.contentSecurityPolicy(c ->
                                        c.policyDirectives(
                                                "default-src 'none'; base-uri 'none'; object-src 'none';"
                                                        + " frame-ancestors 'none'"))
                                .referrerPolicy(r ->
                                        r.policy(
                                                ReferrerPolicyHeaderWriter.ReferrerPolicy
                                                        .NO_REFERRER))
                                .crossOriginResourcePolicy(c ->
                                        c.policy(
                                                CrossOriginResourcePolicyHeaderWriter
                                                        .CrossOriginResourcePolicy.SAME_ORIGIN)))
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(
                        e -> e.authenticationEntryPoint(signIn).accessDeniedHandler(refused))
                .addFilterAfter(who, AuthorizationFilter.class)
                .authorizeHttpRequests(a -> {
                    // The end of a line that was open for a while. Its beginning was checked.
                    a.dispatcherTypeMatchers(DispatcherType.ASYNC).permitAll();
                    // Up or down, and numbers without names, on the port that only this computer
                    // can reach.
                    a.requestMatchers(EndpointRequest.to("health", "prometheus")).permitAll();
                    // What anyone may read who scans a label. The database decides what that is.
                    if (mode.equals("jwt"))
                        a.requestMatchers(HttpMethod.GET, "/api/v3/public/**").permitAll();
                    if (mode.equals("jwt")) a.anyRequest().authenticated();
                    else a.anyRequest().denyAll();
                });
        if (mode.equals("jwt"))
            http.oauth2ResourceServer(o ->
                    o.jwt(Customizer.withDefaults())
                            .authenticationEntryPoint(signIn)
                            .accessDeniedHandler(refused));
        return http.build();
    }
}
