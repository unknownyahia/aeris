package aeris.operations.internal;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/** Sends an alert to the web address from the settings, for example a channel of a chat program. */
@Component
public class AlertPost {
    private static final Logger LOG = LoggerFactory.getLogger(AlertPost.class);
    private final HttpClient http =
            HttpClient.newBuilder()
                    .connectTimeout(Duration.ofSeconds(5))
                    .followRedirects(HttpClient.Redirect.NEVER)
                    .build();
    private final ObjectMapper json;
    private final String address;
    private final String product;

    AlertPost(
            ObjectMapper json,
            @Value("${aeris.alert-address:}") String address,
            @Value("${aeris.product-name:AERIS}") String product) {
        this.json = json;
        this.address = address.strip();
        this.product = product;
    }

    /** Returns whether it has arrived. Without an address, the log is the only place, and that counts as told. */
    public boolean send(String rule, boolean over, String detail, Instant since) {
        String text = product + (over ? ": over again. " : ": ") + detail + " (" + rule + ")";
        if (over) LOG.info("ALERT over: {} {}", rule, detail);
        else LOG.error("ALERT {}: {}", rule, detail);
        if (address.isEmpty()) return true;
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("text", text);
        body.put("rule", rule);
        body.put("state", over ? "over" : "problem");
        body.put("detail", detail);
        body.put("since", since.toString());
        body.put("whatToDo", "docs/operations.md, " + rule);
        try {
            HttpResponse<Void> answer =
                    http.send(
                            HttpRequest.newBuilder(URI.create(address))
                                    .timeout(Duration.ofSeconds(10))
                                    .header("Content-Type", "application/json")
                                    .POST(
                                            HttpRequest.BodyPublishers.ofString(
                                                    json.writeValueAsString(body)))
                                    .build(),
                            HttpResponse.BodyHandlers.discarding());
            if (answer.statusCode() / 100 == 2) return true;
            LOG.warn("The alert address answered {}", answer.statusCode());
        } catch (IOException | IllegalArgumentException problem) {
            // The address can hold a password, so it never goes into the log.
            LOG.warn("The alert did not arrive: {}", problem.getClass().getSimpleName());
        } catch (InterruptedException stopped) {
            Thread.currentThread().interrupt();
        }
        return false;
    }
}
