package aeris.testing;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.net.Socket;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.MissingNode;

/**
 * The base of all tests of /api/v3: a real server, real signed tokens, the restricted database user and the row rules.
 * Every answer is compared with the contract, without any extra line in a test.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "aeris.security.mode=jwt",
            "aeris.security.allow-loopback-http-idp=true",
            "server.address=127.0.0.1",
            "aeris.test.default-actor=false"
        })
public abstract class ApiTest {
    private static final HttpClient HTTP = HttpClient.newHttpClient();
    private static final ObjectMapper JSON = new ObjectMapper();

    /** Knows one virus, and can be sent away. */
    protected static final ScannerStandIn SCANNER = new ScannerStandIn();

    @LocalServerPort private int port;

    /** The administrator of the throwaway database, for looking behind the scenes. The product never has this. */
    @Autowired protected JdbcClient admin;

    @DynamicPropertySource
    static void settings(DynamicPropertyRegistry registry) {
        SignInService.settings(registry);
        registry.add("aeris.files.scanner", SCANNER::address);
    }

    /** A made-up person with an own account. */
    public record Person(String subject, String name) {
        public String email() {
            return name.toLowerCase().replaceAll("[^a-z]", "") + "@test.invalid";
        }

        public String token() {
            return SignInService.token(subject, name, email());
        }
    }

    public record Answer(int status, JsonNode body, HttpResponse<String> raw) {
        public String text(String path) {
            return at(path).asString();
        }

        /** `at("items.0.name")` */
        public JsonNode at(String path) {
            JsonNode node = body == null ? MissingNode.getInstance() : body; // a table is no JSON
            for (String step : path.split("\\."))
                node = step.matches("\\d+") ? node.path(Integer.parseInt(step)) : node.path(step);
            return node;
        }

        public UUID id() {
            return UUID.fromString(text("id"));
        }

        public String version() {
            return raw.headers().firstValue("ETag").orElse(null);
        }
    }

    protected Person person(String name) {
        return new Person(name.toLowerCase() + "-" + UUID.randomUUID(), name);
    }

    /** A new organisation with this person as its owner. */
    protected UUID organisation(Person owner, String name) {
        return as(owner)
                .post("/organisations", Map.of("name", name, "kind", "OPERATOR", "country", "QA"))
                .expect(201)
                .id();
    }

    /** Adds a person to an organisation the way people do it: with an invitation. */
    protected Person member(Caller owner, String name, String role) {
        Person person = person(name);
        String link =
                owner.post("/invitations", Map.of("email", person.email(), "role", role))
                        .expect(201)
                        .text("link");
        as(person)
                .post(
                        "/invitations/accept",
                        Map.of("secret", link.substring(link.lastIndexOf('/') + 1)))
                .expect(200);
        return person;
    }

    protected Caller as(Person person) {
        return new Caller(person == null ? null : person.token(), null, Map.of());
    }

    /** With a token as it is, also a wrong one. */
    protected Caller bearing(String token) {
        return new Caller(token, null, Map.of());
    }

    /** A device with the account that "aeris device" gives it. */
    protected Caller asDevice(UUID source) {
        String account = "device-" + source;
        return new Caller(
                SignInService.token(
                        Map.of(
                                "sub",
                                UUID.nameUUIDFromBytes(account.getBytes()).toString(),
                                "azp",
                                account)),
                null,
                Map.of());
    }

    protected final class Caller {
        private final String token;
        private final UUID organisation;
        private final Map<String, String> headers;

        private Caller(String token, UUID organisation, Map<String, String> headers) {
            this.token = token;
            this.organisation = organisation;
            this.headers = headers;
        }

        public Caller in(UUID organisation) {
            return new Caller(token, organisation, headers);
        }

        public Caller with(String header, String value) {
            Map<String, String> more = new LinkedHashMap<>(headers);
            more.put(header, value);
            return new Caller(token, organisation, more);
        }

        /** For changes: the version of the drone or part that was seen last. */
        public Caller seen(String version) {
            return with("If-Match", version);
        }

        public Call get(String path) {
            return send("GET", path, null);
        }

        public Call post(String path, Object body) {
            return send("POST", path, body);
        }

        public Call patch(String path, Object body) {
            return send("PATCH", path, body);
        }

        public Call put(String path, Object body) {
            return send("PUT", path, body);
        }

        public Call delete(String path) {
            return send("DELETE", path, null);
        }

        /** Sends a file as it is. */
        public Call upload(String name, byte[] content) {
            return with(
                            "X-File-Name",
                            URLEncoder.encode(name, StandardCharsets.UTF_8).replace("+", "%20"))
                    .send("POST", "/files", content);
        }

        /** Begins to send a file over a weak signal: the first bytes arrive, and the rest does not come. */
        public Socket beginUpload(String name, int size) throws IOException {
            Socket line = new Socket("127.0.0.1", port);
            line.getOutputStream()
                    .write(
                            """
                            POST /api/v3/files HTTP/1.1
                            Host: 127.0.0.1
                            Authorization: Bearer %s
                            X-File-Name: %s
                            Content-Type: application/octet-stream
                            Content-Length: %d

                            the beginning\
                            """
                                    .formatted(token, name, size)
                                    .replace("\n", "\r\n")
                                    .getBytes(StandardCharsets.UTF_8));
            return line;
        }

        /** Opens a line on which AERIS tells what happens. */
        public Line listen(String path) throws IOException, InterruptedException {
            var request =
                    HttpRequest.newBuilder(
                                    URI.create("http://127.0.0.1:" + port + "/api/v3" + path))
                            .header("Authorization", "Bearer " + token)
                            .build();
            var answer = HTTP.send(request, HttpResponse.BodyHandlers.ofInputStream());
            assertEquals(200, answer.statusCode());
            assertTrue(
                    answer.headers()
                            .firstValue("Content-Type")
                            .orElse("")
                            .startsWith("text/event-stream"));
            return new Line(
                    new BufferedReader(
                            new InputStreamReader(answer.body(), StandardCharsets.UTF_8)));
        }

        /** Opens a file, without looking at the contract. */
        public HttpResponse<byte[]> download(String path) {
            var request =
                    HttpRequest.newBuilder(
                            URI.create("http://127.0.0.1:" + port + "/api/v3" + path));
            if (token != null) request.header("Authorization", "Bearer " + token);
            if (organisation != null) request.header("X-Organisation", organisation.toString());
            try {
                return HTTP.send(request.build(), HttpResponse.BodyHandlers.ofByteArray());
            } catch (IOException | InterruptedException problem) {
                throw new IllegalStateException(problem);
            }
        }

        private Call send(String method, String path, Object body) {
            var request =
                    HttpRequest.newBuilder(
                            URI.create("http://127.0.0.1:" + port + "/api/v3" + path));
            if (token != null) request.header("Authorization", "Bearer " + token);
            if (organisation != null) request.header("X-Organisation", organisation.toString());
            if (List.of("POST", "PUT").contains(method) && !headers.containsKey("Idempotency-Key"))
                request.header("Idempotency-Key", UUID.randomUUID().toString());
            headers.forEach((name, value) -> {
                if (value != null) request.header(name, value);
            });
            if (body != null && !headers.containsKey("Content-Type"))
                request.header(
                        "Content-Type",
                        body instanceof byte[] ? "application/octet-stream" : "application/json");
            request.method(
                    method,
                    switch (body) {
                        case null -> HttpRequest.BodyPublishers.noBody();
                        case byte[] file -> HttpRequest.BodyPublishers.ofByteArray(file);
                        case String text -> HttpRequest.BodyPublishers.ofString(text);
                        default ->
                                HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body));
                    });
            try {
                HttpResponse<String> raw =
                        HTTP.send(request.build(), HttpResponse.BodyHandlers.ofString());
                String type = raw.headers().firstValue("Content-Type").orElse(null);
                JsonNode json =
                        raw.body().isEmpty() || type == null || !type.contains("json")
                                ? null
                                : JSON.readTree(raw.body());
                List<String> wrong =
                        Contract.differences(method, path, raw.statusCode(), type, json);
                return new Call(
                        method + " " + path, new Answer(raw.statusCode(), json, raw), wrong);
            } catch (IOException problem) {
                throw new IllegalStateException(problem);
            } catch (InterruptedException stopped) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(stopped);
            }
        }
    }

    /** What somebody hears who listens. */
    public record Heard(String name, JsonNode data) {}

    public record Line(BufferedReader text) implements AutoCloseable {
        /** The next thing that happens, or nothing when the line has ended. */
        public Heard next() throws IOException {
            String name = null;
            for (String line; (line = text.readLine()) != null; ) {
                if (line.startsWith("event:")) name = line.substring(6).strip();
                if (line.startsWith("data:"))
                    return new Heard(name, JSON.readTree(line.substring(5)));
            }
            return null;
        }

        @Override
        public void close() throws IOException {
            text.close();
        }
    }

    /** An answer that still has to be judged: `expect(201)`, or `refused(409, "LAST_OWNER")`. */
    public record Call(String what, Answer answer, List<String> differences) {
        public Answer expect(int status) {
            assertEquals(status, answer.status(), () -> what + " answered " + answer.raw().body());
            assertEquals(List.of(), differences, () -> what + " differs from openapi.yaml");
            return answer;
        }

        public Answer refused(int status, String code) {
            expect(status);
            assertEquals(code, answer.text("code"), what);
            assertEquals(
                    answer.raw().headers().firstValue("X-Request-Id").orElse("none"),
                    answer.text("requestId"),
                    "the number for support");
            return answer;
        }
    }
}
