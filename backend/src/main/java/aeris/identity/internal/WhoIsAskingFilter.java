package aeris.identity.internal;

import aeris.identity.api.Actor;
import aeris.identity.api.ActorScope;
import aeris.identity.api.Role;
import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import aeris.shared.RequestLimit;
import aeris.shared.UuidV7;
import aeris.shared.web.ProblemWriter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.MDC;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Runs after the token was checked. The token says only who the person is. Where the person belongs is read from the
 * database for every request, so a removed right stops at once.
 */
@Component
public class WhoIsAskingFilter extends OncePerRequestFilter {
    public static final String ORGANISATION = "X-Organisation";

    /** The accounts that "aeris device" makes begin with this. The sign-in service writes the account into the token. */
    private static final String DEVICE = "device-";

    /** The one thing that a device can do: send a test. */
    private static final Pattern STEERING = Pattern.compile("/api/v3/drones/[^/]+/flight/orders");

    private static final Pattern DEVICE_DOOR = Pattern.compile("/api/v3/parts/[^/]+/evidence");

    private final JdbcClient jdbc;
    private final ActorScope scope;
    private final ProblemWriter problems;
    private final RequestLimit limit;

    WhoIsAskingFilter(
            JdbcClient jdbc, ActorScope scope, ProblemWriter problems, RequestLimit limit) {
        this.jdbc = jdbc;
        this.scope = scope;
        this.problems = problems;
        this.limit = limit;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication signedIn = SecurityContextHolder.getContext().getAuthentication();
        if (signedIn == null || !(signedIn.getPrincipal() instanceof Jwt token)) {
            chain.doFilter(
                    request,
                    response); // a public address, or the security rules have refused already
            return;
        }
        Actor actor;
        try {
            String who = token.getIssuer() + " " + token.getSubject();
            boolean steers =
                    "POST".equals(request.getMethod())
                            && STEERING.matcher(request.getRequestURI()).matches();
            int most = steers ? RequestLimit.ORDERS : RequestLimit.MOST;
            long wait = limit.take(steers ? "orders of " + who : who, most);
            if (wait > 0) {
                response.setHeader("Retry-After", Long.toString(wait));
                throw Refusal.of(
                        ErrorCode.TOO_MANY_REQUESTS,
                        "That were more than " + most + " requests in a minute.");
            }
            String account = token.getClaimAsString("azp");
            actor =
                    account != null && account.startsWith(DEVICE)
                            ? device(account, request)
                            : person(token, request);
            if (actor.organisation() != null)
                MDC.put("organisation", actor.organisation().toString());
        } catch (Refusal refusal) {
            problems.write(request, response, refusal);
            return;
        }
        Exception[] thrown = new Exception[1];
        scope.as(
                actor,
                () -> {
                    try {
                        chain.doFilter(request, response);
                    } catch (IOException | ServletException problem) {
                        thrown[0] = problem;
                    }
                    return null;
                });
        if (thrown[0] instanceof IOException problem) throw problem;
        if (thrown[0] instanceof ServletException problem) throw problem;
    }

    private Actor person(Jwt token, HttpServletRequest request) {
        Actor person = person(token);
        MDC.put("person", person.person().toString());
        return choose(person, request.getHeader(ORGANISATION));
    }

    /** A device that was switched off, or lost its account, is nobody from the next request on. */
    private Actor device(String account, HttpServletRequest request) {
        Actor device =
                jdbc.sql("SELECT source_id, organisation_id FROM sign_in_device(?)")
                        .param(account)
                        .query((row, n) ->
                                Actor.device(
                                        row.getObject(1, UUID.class), row.getObject(2, UUID.class)))
                        .optional()
                        .orElseThrow(() ->
                                Refusal.of(
                                        ErrorCode.SIGN_IN_REQUIRED,
                                        "This device is switched off, or its account was taken away."));
        MDC.put("device", device.device().toString());
        String wanted = request.getHeader(ORGANISATION);
        if (wanted != null
                && !wanted.isBlank()
                && !device.organisation().toString().equalsIgnoreCase(wanted.strip()))
            throw Refusal.notFound("This organisation");
        if (!"POST".equals(request.getMethod())
                || !DEVICE_DOOR.matcher(request.getRequestURI()).matches())
            throw Refusal.of(
                    ErrorCode.PERMISSION_MISSING,
                    "A device can only send tests: POST /api/v3/parts/{battery}/evidence.");
        return device;
    }

    private Actor person(Jwt token) {
        String issuer = token.getIssuer() == null ? "" : token.getIssuer().toString();
        String subject = token.getSubject();
        String name = first(token, "name", "preferred_username");
        String email = first(token, "email");
        try {
            record Row(UUID person, UUID organisation, String name, String role) {}
            List<Row> rows =
                    jdbc.sql("SELECT * FROM who_is_asking(?, ?, ?, ?, ?)")
                            .params(
                                    UuidV7.generate(),
                                    issuer,
                                    subject,
                                    cut(name == null ? "Account " + tail(subject) : name, 160),
                                    email == null || email.length() > 254 ? null : email)
                            .query((row, n) ->
                                    new Row(
                                            row.getObject(1, UUID.class),
                                            row.getObject(2, UUID.class),
                                            row.getString(3),
                                            row.getString(4)))
                            .list();
            return new Actor(
                    rows.getFirst().person(),
                    issuer,
                    subject,
                    name,
                    email,
                    null,
                    null,
                    rows.stream()
                            .filter(row -> row.organisation() != null)
                            .map(row ->
                                    new Actor.Membership(
                                            row.organisation(),
                                            row.name(),
                                            Role.valueOf(row.role())))
                            .toList());
        } catch (DataAccessException refused) {
            if (refused.getMostSpecificCause() instanceof java.sql.SQLException problem
                    && "42501".equals(problem.getSQLState()))
                throw Refusal.of(ErrorCode.SIGN_IN_REQUIRED, "This account is switched off.");
            throw refused;
        }
    }

    /** The header chooses. Without it, the only organisation counts. A foreign one looks like one that does not exist. */
    private static Actor choose(Actor person, String header) {
        Actor.Membership chosen;
        if (header == null || header.isBlank())
            chosen = person.memberships().size() == 1 ? person.memberships().getFirst() : null;
        else
            chosen =
                    person.memberships().stream()
                            .filter(m ->
                                    m.organisation().toString().equalsIgnoreCase(header.strip()))
                            .findFirst()
                            .orElseThrow(() -> Refusal.notFound("This organisation"));
        if (chosen == null) return person;
        return new Actor(
                person.person(),
                person.issuer(),
                person.subject(),
                person.name(),
                person.email(),
                chosen.organisation(),
                chosen.role(),
                person.memberships());
    }

    private static String first(Jwt token, String... claims) {
        for (String claim : claims)
            if (token.getClaims().get(claim) instanceof String text && !text.isBlank())
                return text.strip();
        return null;
    }

    private static String tail(String subject) {
        return subject.substring(Math.max(0, subject.length() - 4));
    }

    private static String cut(String text, int length) {
        return text.length() <= length ? text : text.substring(0, length);
    }
}
