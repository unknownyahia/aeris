package aeris.shared.web;

import aeris.shared.UuidV7;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Gives every request a number. It stands in every log line and in every error, so a person can tell support one
 * number instead of a story. The website sends its own number along, and both logs then fit together. As soon as the
 * token is checked, the lines also carry the number of the person, never the name.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestIdFilter extends OncePerRequestFilter {
    public static final String HEADER = "X-Request-Id";
    private static final String NAME = "requestId";

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String given = request.getHeader(HEADER);
        String id =
                given != null && given.matches("[A-Za-z0-9-]{8,64}")
                        ? given
                        : UuidV7.generate().toString();
        request.setAttribute(NAME, id);
        response.setHeader(HEADER, id);
        MDC.put(NAME, id);
        try {
            chain.doFilter(request, response);
        } finally {
            MDC.clear();
        }
    }

    static String of(HttpServletRequest request) {
        return request.getAttribute(NAME) instanceof String id ? id : "unknown";
    }
}
