package aeris.shared;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import aeris.testing.ApiTest;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpRequest.BodyPublisher;
import java.net.http.HttpRequest.BodyPublishers;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.boot.test.web.server.LocalServerPort;

/** What the backend does with too many, too large and foreign requests. */
class WebProtectionTest extends ApiTest {
    private static final HttpClient HTTP = HttpClient.newHttpClient();
    @LocalServerPort private int door;

    @Test
    void theThreeHundredAndFirstRequestInAMinuteIsRefused() {
        var busy = as(person("Busy"));
        for (int i = 0; i < RequestLimit.MOST; i++) busy.get("/me").expect(200);
        var refused = busy.get("/me").refused(429, "TOO_MANY_REQUESTS");
        long wait = refused.raw().headers().firstValueAsLong("Retry-After").orElseThrow();
        assertTrue(wait >= 1 && wait <= 60, "Retry-After: " + wait);
        as(person("Calm")).get("/me").expect(200);
    }

    @Test
    void aMinuteLaterEverythingWorksAgain() {
        var now = new AtomicReference<>(Instant.parse("2027-03-05T09:00:00Z"));
        var limit =
                new RequestLimit(
                        new Clock() {
                            @Override
                            public Instant instant() {
                                return now.get();
                            }

                            @Override
                            public ZoneOffset getZone() {
                                return ZoneOffset.UTC;
                            }

                            @Override
                            public Clock withZone(java.time.ZoneId zone) {
                                return this;
                            }
                        });
        for (int i = 0; i < RequestLimit.MOST; i++)
            assertEquals(0, limit.take("layla", RequestLimit.MOST));
        now.set(now.get().plusMillis(59_500));
        assertEquals(1, limit.take("layla", RequestLimit.MOST));
        assertEquals(0, limit.take("omar", RequestLimit.MOST));
        now.set(now.get().plusMillis(500));
        assertEquals(0, limit.take("layla", RequestLimit.MOST));
    }

    @Test
    void aRequestIsAtMostOneMegabyteAndSaysSo() throws Exception {
        String token = person("Writer").token();
        String large = "{\"name\":\"" + "x".repeat(1024 * 1024) + "\"}";
        assertEquals(413, post(token, BodyPublishers.ofString(large)).statusCode());
        var unknown =
                post(
                        token,
                        BodyPublishers.ofInputStream(() -> new ByteArrayInputStream(new byte[10])));
        assertEquals(413, unknown.statusCode());
        assertTrue(unknown.body().contains("REQUEST_TOO_LARGE"), unknown.body());
        assertEquals(401, post("nonsense", BodyPublishers.ofString(large)).statusCode());
    }

    private HttpResponse<String> post(String token, BodyPublisher body) throws Exception {
        return ask(
                request("/api/v3/organisations")
                        .header("Authorization", "Bearer " + token)
                        .header("Content-Type", "application/json")
                        .POST(body));
    }

    @Test
    void everyAnswerTellsTheBrowserToRunNothing() throws Exception {
        String token = person("Reader").token();
        for (String path :
                List.of("/api/v3/me", "/api/v3/parts", "/api/v3/drones", "/nowhere", "/"))
            for (String bearer : List.of(token, "nonsense")) {
                var answer = ask(request(path).header("Authorization", "Bearer " + bearer).GET());
                Map.of(
                                "Content-Security-Policy",
                                "default-src 'none'; base-uri 'none'; object-src 'none';"
                                        + " frame-ancestors 'none'",
                                "X-Content-Type-Options",
                                "nosniff",
                                "Referrer-Policy",
                                "no-referrer",
                                "Cross-Origin-Resource-Policy",
                                "same-origin")
                        .forEach((name, value) ->
                                assertEquals(
                                        value,
                                        answer.headers().firstValue(name).orElse("missing"),
                                        path + " " + name));
                assertTrue(
                        answer.headers()
                                .firstValue("Cache-Control")
                                .orElse("")
                                .contains("no-store"),
                        path);
            }
    }

    @Test
    void noOtherWebsiteMayReadAnAnswerAndNothingIsEchoed() throws Exception {
        String token = person("Visitor").token();
        for (String method : List.of("GET", "OPTIONS")) {
            var answer =
                    ask(
                            request("/api/v3/me")
                                    .header("Authorization", "Bearer " + token)
                                    .header("Origin", "https://evil.example")
                                    .header("Access-Control-Request-Method", "GET")
                                    .method(method, BodyPublishers.noBody()));
            assertFalse(
                    answer.headers().firstValue("Access-Control-Allow-Origin").isPresent(), method);
        }
        var trace =
                ask(
                        request("/api/v3/me")
                                .header("Authorization", "Bearer " + token)
                                .method("TRACE", BodyPublishers.noBody()));
        assertTrue(trace.statusCode() >= 400, "TRACE: " + trace.statusCode());
        assertFalse(trace.body().contains(token));
    }

    @Test
    void theSameNameTwiceInAnAddressIsNotGuessed() {
        Person owner = person("Twice");
        var caller = as(owner).in(organisation(owner, "Twice"));
        caller.get("/parts?where=INSTALLED").expect(200);
        caller.get("/parts?where=INSTALLED&where=RETIRED").refused(400, "BAD_REQUEST");
        caller.get("/parts?limit=5&limit=6").refused(400, "BAD_REQUEST");
    }

    @Test
    void theLogSaysWhoAskedWithoutAName() {
        var log = (Logger) LoggerFactory.getLogger("aeris.requests");
        var lines = new ListAppender<ILoggingEvent>();
        lines.start();
        log.addAppender(lines);
        try {
            Person person = person("Zubaida");
            var me = as(person).get("/me").expect(200);
            var line = lines.list.getLast();
            assertEquals(me.text("id"), line.getMDCPropertyMap().get("person"));
            assertEquals(
                    me.raw().headers().firstValue("X-Request-Id").orElseThrow(),
                    line.getMDCPropertyMap().get("requestId"));
            String all = line.getMDCPropertyMap() + " " + line.getKeyValuePairs();
            assertFalse(all.contains("Zubaida") || all.contains(person.email()), all);
        } finally {
            log.detachAppender(lines);
        }
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + door + path));
    }

    private static HttpResponse<String> ask(HttpRequest.Builder request) throws Exception {
        return HTTP.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }
}
