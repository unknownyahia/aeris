package aeris.operations;

import static org.junit.jupiter.api.Assertions.*;

import aeris.operations.application.Watch;
import aeris.shared.TestDatabase;
import aeris.testing.ScannerStandIn;
import com.sun.net.httpserver.HttpServer;
import io.micrometer.core.instrument.MeterRegistry;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** Somebody is told when something is wrong: once when it begins and once when it is over. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(WatchTest.Time.class)
class WatchTest {
    /** The address that gets the alerts, and a website that can be switched off. */
    private static final HttpServer SERVER = server();

    private static final List<String> TOLD = new CopyOnWriteArrayList<>();
    private static final ScannerStandIn SCANNER = new ScannerStandIn();
    private static volatile int answer = 200;
    private static volatile boolean websiteReady = true;

    private static HttpServer server() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext(
                    "/alerts",
                    exchange -> {
                        String body = new String(exchange.getRequestBody().readAllBytes());
                        if (answer == 200) TOLD.add(body);
                        exchange.sendResponseHeaders(answer, -1);
                        exchange.close();
                    });
            server.createContext(
                    "/health",
                    exchange -> {
                        exchange.sendResponseHeaders(websiteReady ? 200 : 503, -1);
                        exchange.close();
                    });
            server.start();
            return server;
        } catch (IOException problem) {
            throw new IllegalStateException(problem);
        }
    }

    static final class Hands extends Clock {
        Instant now = Instant.now();

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }

    @TestConfiguration
    static class Time {
        @Bean
        @Primary
        Hands hands() {
            return new Hands();
        }
    }

    @DynamicPropertySource
    static void settings(DynamicPropertyRegistry registry) {
        String database = TestDatabase.fresh("aeris_test_watch");
        String here = "http://127.0.0.1:" + SERVER.getAddress().getPort();
        registry.add("spring.datasource.url", () -> database);
        registry.add("aeris.alert-address", () -> here + "/alerts?token=secret-word");
        registry.add("aeris.watch.website", () -> here + "/health");
        registry.add("aeris.watch.folders", () -> ""); // the disk of this computer may well be full
        registry.add("aeris.files.scanner", SCANNER::address);
    }

    @Autowired private Watch watch;
    @Autowired private Hands clock;
    @Autowired private JdbcClient admin;
    @Autowired private ObjectMapper json;
    @Autowired private MeterRegistry numbers;

    @Value("${local.management.port}")
    private int health;

    @Value("${local.server.port}")
    private int port;

    @BeforeEach
    void allIsWell() {
        websiteReady = true;
        SCANNER.away = false;
        SCANNER.knowledge = day(clock.now);
        answer = 200;
        admin.sql("DELETE FROM background_job").update();
        admin.sql("DELETE FROM history_alarm").update();
        admin.sql(
                        "INSERT INTO background_job (name, night, finished_at) VALUES ('backup', current_date, now())")
                .update();
        look(1);
        TOLD.clear();
    }

    /** As ClamAV writes it, with two spaces before a single digit. */
    private static String day(Instant at) {
        String[] words =
                DateTimeFormatter.ofPattern("EEE MMM|d|HH:mm:ss yyyy", Locale.ENGLISH)
                        .withZone(ZoneOffset.UTC)
                        .format(at)
                        .split("\\|");
        return "%s %2s %s".formatted((Object[]) words);
    }

    /** One look per minute. */
    private void look(int minutes) {
        for (int i = 0; i < minutes; i++) {
            clock.now = clock.now.plus(Duration.ofMinutes(1));
            watch.look();
        }
    }

    private List<String> told() {
        return TOLD.stream()
                .map(json::readTree)
                .map(m -> m.path("rule").asString() + " " + m.path("state").asString())
                .toList();
    }

    @Test
    void oneMessageWhenItBeginsAndOneWhenItIsOver() {
        websiteReady = false;
        look(2);
        assertEquals(List.of(), told(), "a restart takes less than two minutes and is no news");
        look(30);
        assertEquals(List.of("website-not-ready problem"), told(), "once, and not every minute");
        websiteReady = true;
        look(5);
        assertEquals(List.of("website-not-ready problem", "website-not-ready over"), told());
        JsonNode message = json.readTree(TOLD.getFirst());
        assertTrue(message.path("text").asString().startsWith("AERIS: The website cannot work"));
        assertEquals("docs/operations.md, website-not-ready", message.path("whatToDo").asString());
        assertEquals(
                "none",
                admin.sql(
                                "SELECT coalesce(string_agg(rule, ', '), 'none') FROM system_alert WHERE over_at IS NULL")
                        .query(String.class)
                        .single());
    }

    @Test
    void aScannerThatIsAwayOrLearnsNothingNewIsNoticed() {
        SCANNER.away = true;
        look(9);
        assertEquals(List.of(), told(), "it reads its lists again now and then");
        look(3);
        assertEquals(List.of("virus-scanner problem"), told());
        SCANNER.away = false;
        look(1);
        assertEquals(List.of("virus-scanner problem", "virus-scanner over"), told());
        TOLD.clear();
        SCANNER.knowledge = day(clock.now.minus(Duration.ofDays(9)));
        look(12);
        assertEquals(List.of("virus-scanner problem"), told());
        assertTrue(TOLD.getFirst().contains("nothing new for 9 days"));
    }

    @Test
    void aMessageThatDidNotArriveIsSentAgain() {
        answer = 500;
        websiteReady = false;
        look(5);
        assertEquals(List.of(), told());
        answer = 200;
        look(3);
        assertEquals(List.of("website-not-ready problem"), told());
        websiteReady = true;
        look(1);
    }

    @Test
    void aMissingBackupAndEveryBrokenHistoryAreNews() {
        admin.sql("UPDATE background_job SET finished_at = ? WHERE name = 'backup'")
                .param(java.sql.Timestamp.from(clock.now.minus(Duration.ofHours(27))))
                .update();
        look(3);
        assertEquals(List.of("no-backup problem"), told());
        for (int i = 1; i <= 2; i++) {
            admin.sql(
                            "INSERT INTO history_alarm (asset_id, position, table_name, record_id, problem) VALUES (gen_random_uuid(), 3, 'evidence', gen_random_uuid(), 'the record was changed')")
                    .update();
            look(3);
        }
        assertEquals(
                List.of("no-backup problem", "broken-history problem", "broken-history problem"),
                told());
        assertTrue(TOLD.getLast().contains("2 histories were changed outside AERIS"));
        assertTrue(numbers.get("aeris.backup.age").gauge().value() > 26 * 3600);
        assertEquals(2, numbers.get("aeris.open.alerts").gauge().value());
    }

    @Test
    void everyMinuteIsWrittenDown() {
        admin.sql("DELETE FROM uptime_day").update();
        look(1);
        assertEquals(
                "1 0",
                admin.sql("SELECT minutes_ready || ' ' || minutes_not_ready FROM uptime_day")
                        .query(String.class)
                        .single());
    }

    private HttpResponse<String> ask(String path) throws Exception {
        return ask(health, path);
    }

    private HttpResponse<String> ask(int port, String path) throws Exception {
        return HttpClient.newHttpClient()
                .send(
                        HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                                .build(),
                        HttpResponse.BodyHandlers.ofString());
    }

    @Test
    void healthSaysUpOrDownAndTheNumbersNameNobody() throws Exception {
        assertEquals("{\"status\":\"UP\"}", ask("/health/live").body());
        assertEquals("{\"status\":\"UP\"}", ask("/health/ready").body());
        ask(port, "/api/v3/parts/a-secret-place");
        look(1);
        String metrics = "";
        for (int i = 0; i < 20 && !metrics.contains("aeris_backup_age_seconds"); i++) {
            metrics = ask("/metrics").body();
            TimeUnit.MILLISECONDS.sleep(100);
        }
        for (String name :
                List.of(
                        "aeris_backup_age_seconds",
                        "aeris_checkpoint_age_seconds",
                        "aeris_open_alerts",
                        "hikaricp_connections_active",
                        "http_server_requests_seconds")) assertTrue(metrics.contains(name), name);
        assertFalse(
                metrics.contains("secret"),
                "neither the alert address nor what somebody asked for");
        assertEquals(401, ask("/env").statusCode());
        assertEquals(401, ask("/heapdump").statusCode());
    }
}
