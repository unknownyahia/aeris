package aeris.shared;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import aeris.testing.ApiTest;
import aeris.testing.Contract;
import aeris.testing.Pictures;
import aeris.testing.Workshop;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.ObjectMapper;

/**
 * "Only the good case" is behind more of our mistakes than anything else. So every address gets what nobody expects: in
 * each place of its body, in its path, behind its question mark and in its headers. AERIS may refuse all of it, in the
 * words of the contract. It never stumbles.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class StrangeInputTest extends ApiTest {
    /** Half of a sign that needs two. No text in Java can be sent with it, so it is put in at the end. */
    private static final String HALF = "HALF-A-SIGN";

    private static final List<Object> ANYWHERE =
            Arrays.asList(null, "", true, List.of(), Map.of(), Arrays.asList((Object) null));
    private static final List<Object> AS_WORDS =
            List.of(
                    " ",
                    "x".repeat(20_000),
                    "a\u0000b",
                    "\u202e😀'\";--<b>",
                    HALF,
                    7,
                    "2026-02-30",
                    "9999-12-31",
                    "0000-01-01T00:00:00Z",
                    "+999999999-12-31",
                    "+999999999-12-31T23:59:59Z");
    private static final List<Object> AS_NUMBERS =
            List.of(
                    -1,
                    0,
                    1e300,
                    new BigDecimal("99999999999999999999999999"),
                    new BigDecimal("0.000000000000000001"),
                    "12",
                    "NaN");
    private static final List<String> WHOLE =
            List.of("", "null", "[]", "7", "{", "{\"a\":{}", "[".repeat(5_000), "\u0000");
    private static final List<String> BEHIND_THE_QUESTION_MARK =
            List.of(
                    "",
                    "-1",
                    "0",
                    "99999999999999999999",
                    "x",
                    "%00",
                    "%FF",
                    "%F0%9F%98%80",
                    "%27%20OR%201%3D1%20--",
                    "x".repeat(3_000));

    /** The web server itself refuses %00 and a slash (%2F), before any program of ours sees them. */
    private static final List<String> IN_THE_PATH =
            List.of("x", "%27", "%3B", "%0A", UUID.randomUUID().toString(), "x".repeat(300));

    /** Written by other tests as bytes, or a line that never ends. */
    private static final Set<String> OTHERS = Set.of("POST /files", "GET /drones/{droneId}/live");

    private final ObjectMapper json = new ObjectMapper();
    private final Map<String, String> real = new HashMap<>();
    private Person owner;
    private Person now;
    private int asked;
    private int all;

    /** One of everything that an address can be about, so a request gets as far as possible. */
    @BeforeAll
    void oneOfEverything() {
        Workshop workshop = new Workshop(admin);
        owner = person("Owner of strange things");
        UUID organisation = organisation(owner, "Strange");
        Caller she = as(owner);
        she.post(
                        "/test-protocols/CAP-TEST:0.1/activation",
                        Map.of("reviewedBy", "Dr. Test", "reviewedOn", "2026-01-05"))
                .expect(200);
        UUID battery = workshop.part(organisation, workshop.model());
        UUID bench = she.post("/sources", Workshop.tester()).expect(201).id();
        Answer test =
                she.post(
                                "/parts/" + battery + "/evidence",
                                Workshop.capacityTest(
                                        bench, Instant.now().minus(5, ChronoUnit.DAYS), 34))
                        .expect(201);
        real.put("partId", battery.toString());
        real.put("sourceId", bench.toString());
        real.put("evidenceId", test.text("evidence.id"));
        real.put("assessmentId", test.text("health.assessmentId"));
        real.put("droneId", workshop.drone(organisation).toString());
        real.put("fileId", she.upload("a.png", Pictures.png(9, 9)).expect(201).text("id"));
        real.put(
                "fleetId",
                she.post("/fleets", Map.of("code", "N", "name", "N")).expect(201).text("id"));
        real.put(
                "modelId",
                she.post(
                                "/drone-models",
                                Map.of("maker", "M", "name", "N", "batteries", 1, "motors", 4))
                        .expect(201)
                        .text("id"));
        real.put("protocolId", "CAP-TEST:0.1");
        real.put("slot", "BATTERY_PRIMARY");
        real.put(
                "token",
                she.post("/parts/" + battery + "/labels", Map.of("reason", "The old one is lost"))
                        .expect(201)
                        .text("token"));
        member(she, "Tom", "TECHNICIAN");
        real.put("memberId", she.get("/members").expect(200).text("items.1.id"));
    }

    static Stream<String> everyAddress() {
        return Contract.addresses().keySet().stream().filter(address -> !OTHERS.contains(address));
    }

    @ParameterizedTest
    @MethodSource
    void everyAddress(String address) {
        List<String> stumbled = new ArrayList<>();
        String method = address.split(" ")[0];
        String path = address.split(" ")[1];
        String right = filled(path) + Contract.question(address);
        Map<String, Object> whole = new LinkedHashMap<>();
        Contract.wholeBody(address).ifPresent(body -> whole.put("body", body));
        Object body = whole.get("body");

        everyPlace(whole, strange -> ask(method, right, strange.get("body"), stumbled));
        if (body != null) WHOLE.forEach(text -> ask(method, right, text, stumbled));
        for (String name : Contract.questions(address))
            for (String value : BEHIND_THE_QUESTION_MARK)
                ask(method, filled(path) + "?" + name + "=" + value, body, stumbled);
        for (String step : path.split("/"))
            if (step.startsWith("{"))
                for (String value : IN_THE_PATH)
                    ask(method, filled(path.replace(step, value)), body, stumbled);
        for (var header : HEADERS.entrySet())
            for (String value : header.getValue())
                judge(
                        caller().with(header.getKey(), value),
                        method,
                        right,
                        body,
                        header.getKey() + ": " + value,
                        stumbled);
        assertEquals(List.of(), stumbled);
    }

    private static final Map<String, List<String>> HEADERS =
            Map.of(
                    "If-Match", List.of("", "x", "\"x\"", "W/\"1\"", "\"99999999999999999999\""),
                    "Idempotency-Key", List.of("", "short", "x".repeat(1_000)),
                    "X-Organisation", List.of("", "x", UUID.randomUUID().toString()),
                    "Accept-Language", List.of("", ";;;q=x", "x".repeat(300)));

    @AfterAll
    void manyThingsWereTried() {
        assertTrue(all > 5_000, () -> "only " + all + " requests");
    }

    private String filled(String path) {
        String full = path;
        for (var id : real.entrySet()) full = full.replace("{" + id.getKey() + "}", id.getValue());
        return full.replaceAll("\\{\\w+}", UUID.randomUUID().toString());
    }

    /** Nobody may ask more than 300 times a minute, so after some time another owner goes on. */
    private Caller caller() {
        if (asked++ % 250 == 0) now = member(as(owner), "Owner " + UUID.randomUUID(), "OWNER");
        return as(now).seen("\"1\"");
    }

    private void ask(String method, String path, Object body, List<String> stumbled) {
        judge(caller(), method, path, body, "", stumbled);
    }

    private void judge(
            Caller caller,
            String method,
            String path,
            Object body,
            String what,
            List<String> stumbled) {
        all++;
        Object sent =
                body == null || body instanceof String
                        ? body
                        : json.writeValueAsString(body).replace(HALF, "\\ud83d");
        Call call =
                switch (method) {
                    case "GET" -> caller.get(path);
                    case "POST" -> caller.post(path, sent);
                    case "PUT" -> caller.put(path, sent);
                    case "PATCH" -> caller.patch(path, sent);
                    default -> caller.delete(path);
                };
        if (call.answer().status() >= 500 || !call.differences().isEmpty())
            stumbled.add(
                    short_(call.what())
                            + " "
                            + what
                            + " with "
                            + short_(sent)
                            + ": "
                            + short_(call.differences()));
    }

    private static String short_(Object text) {
        String all = String.valueOf(text);
        return all.length() <= 400 ? all : all.substring(0, 400) + "…";
    }

    /** Puts one strange value after the other into each place, and everything else stays right. */
    @SuppressWarnings("unchecked")
    private static void everyPlace(Map<String, Object> whole, Consumer<Map<String, Object>> then) {
        for (var place : whole.entrySet()) {
            Object right = place.getValue();
            Stream.concat(
                            ANYWHERE.stream(),
                            right instanceof Number
                                    ? AS_NUMBERS.stream()
                                    : right instanceof String ? AS_WORDS.stream() : Stream.of(7))
                    .forEach(strange -> then.accept(with(whole, place.getKey(), strange)));
            if (right instanceof Map<?, ?> inner)
                everyPlace(
                        (Map<String, Object>) inner,
                        strange -> then.accept(with(whole, place.getKey(), strange)));
            if (right instanceof List<?> list && !list.isEmpty())
                everyPlace(
                        Map.of("0", list.getFirst()),
                        strange ->
                                then.accept(
                                        with(
                                                whole,
                                                place.getKey(),
                                                new ArrayList<>(strange.values()))));
        }
    }

    private static Map<String, Object> with(Map<String, Object> whole, String name, Object value) {
        Map<String, Object> copy = new LinkedHashMap<>(whole);
        copy.put(name, value);
        return copy;
    }
}
