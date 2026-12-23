package aeris.shared.web;

import aeris.shared.ErrorCode;
import aeris.shared.Refusal;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Refuses requests that are too large, and requests that two programs could understand in two ways. Runs after the
 * check of the token.
 *
 * <p>A request is at most one megabyte, a file 25, and it says in advance how large it is. The web server stops reading after
 * that many bytes, so nobody can send more than announced. A word stands only once in an address: with
 * "?where=INSTALLED&where=RETIRED" one program would take the first and another one the last.
 */
@Component
@Order(Ordered.LOWEST_PRECEDENCE - 10)
class RequestShapeFilter extends OncePerRequestFilter {
    private static final long MEGABYTE = 1024 * 1024;
    private final ProblemWriter problems;

    RequestShapeFilter(ProblemWriter problems) {
        this.problems = problems;
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Refusal refusal = problemOf(request);
        if (refusal == null) chain.doFilter(request, response);
        else problems.write(request, response, refusal);
    }

    private static Refusal problemOf(HttpServletRequest request) {
        boolean file = request.getRequestURI().equals("/api/v3/files");
        if (file && request.getContentLengthLong() > 25 * MEGABYTE)
            return Refusal.of(ErrorCode.FILE_TOO_LARGE, "Files can have 25 MB at most.");
        if ((!file && request.getContentLengthLong() > MEGABYTE)
                || request.getHeader("Transfer-Encoding") != null)
            return Refusal.of(
                    ErrorCode.REQUEST_TOO_LARGE,
                    "Send at most 1 MB, and say in Content-Length how much it is. A file goes to /files.");
        if (request.getQueryString() == null) return null;
        if (request.getQueryString().contains("%00"))
            return Refusal.of(
                    ErrorCode.BAD_REQUEST, "The address holds a sign that is none (%00).");
        return UriComponentsBuilder.newInstance()
                .query(request.getQueryString())
                .build()
                .getQueryParams()
                .entrySet()
                .stream()
                .filter(word -> size(word.getValue()) > 1)
                .findFirst()
                .map(word ->
                        Refusal.of(
                                ErrorCode.BAD_REQUEST,
                                word.getKey(),
                                "This word stands in the address more than once."))
                .orElse(null);
    }

    private static int size(List<String> values) {
        return values == null ? 0 : values.size();
    }
}
