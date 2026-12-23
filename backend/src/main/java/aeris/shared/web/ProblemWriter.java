package aeris.shared.web;

import aeris.shared.Refusal;
import com.fasterxml.jackson.annotation.JsonInclude;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/** Writes every error in the one shape that openapi.yaml calls Problem (RFC 9457). */
@Component
public class ProblemWriter {
    @JsonInclude(JsonInclude.Include.NON_NULL)
    record Problem(
            String title,
            int status,
            String code,
            String detail,
            String field,
            List<Refusal.Mistake> problems,
            Long currentVersion,
            String requestId) {}

    private final ObjectMapper json;

    public ProblemWriter(ObjectMapper json) {
        this.json = json;
    }

    public void write(HttpServletRequest request, HttpServletResponse response, Refusal refusal)
            throws IOException {
        if (response.isCommitted()) return; // half an answer is already on its way
        response.resetBuffer();
        response.setStatus(refusal.code().status());
        response.setContentType("application/problem+json");
        response.setCharacterEncoding("UTF-8");
        response.setHeader("Cache-Control", "no-store");
        if (refusal.code().status() == 401) response.setHeader("WWW-Authenticate", "Bearer");
        json.writeValue(
                response.getOutputStream(),
                new Problem(
                        refusal.code().title(),
                        refusal.code().status(),
                        refusal.code().name(),
                        refusal.getMessage(),
                        refusal.field(),
                        refusal.mistakes().isEmpty() ? null : refusal.mistakes(),
                        refusal.currentVersion(),
                        RequestIdFilter.of(request)));
    }
}
