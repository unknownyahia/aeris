package aeris.testing;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeSet;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.yaml.snakeyaml.Yaml;
import tools.jackson.databind.JsonNode;

/**
 * Compares every answer in the tests with docs/api/openapi.yaml. The website's types come from the same file, so
 * a backend that answers something else fails here and not in front of a person.
 */
public final class Contract {
    private static final Map<String, Object> ROOT = read();

    private Contract() {}

    private static Map<String, Object> read() {
        try (var file = Files.newInputStream(Path.of("../docs/api/openapi.yaml"))) {
            return new Yaml().load(file);
        } catch (IOException missing) {
            throw new IllegalStateException("The API file is missing", missing);
        }
    }

    /** Every address as "GET /parts/{partId}", with the package that builds it. */
    public static Map<String, String> addresses() {
        Map<String, String> all = new LinkedHashMap<>();
        map(ROOT, "paths")
                .forEach((path, operations) ->
                        map(operations)
                                .forEach((method, operation) -> {
                                    if (List.of("get", "post", "put", "patch", "delete")
                                            .contains(method))
                                        all.put(
                                                method.toUpperCase() + " " + path,
                                                String.valueOf(
                                                        map(operation).get("x-aeris-package")));
                                }));
        return all;
    }

    /** Every address that answers with one page of a longer list. */
    public static List<String> lists() {
        return addresses().keySet().stream()
                .filter(address -> address.startsWith("GET "))
                .filter(address ->
                        at(address).get("parameters") instanceof List<?> all
                                && all.contains(Map.of("$ref", "#/components/parameters/Limit")))
                .map(address -> address.substring(4))
                .toList();
    }

    /** The permission that an address needs, as its description says. Empty for addresses that everybody may use. */
    public static Optional<String> permission(String address) {
        Map<String, Object> operation = at(address);
        Matcher name =
                Pattern.compile("Permission: `([A-Z_]+)`")
                        .matcher(operation.get("summary") + " " + operation.get("description"));
        return name.find() ? Optional.of(name.group(1)) : Optional.empty();
    }

    /** The smallest body that the contract accepts, or nothing when an address takes no JSON. */
    public static Optional<Object> smallestBody(String address) {
        return body(address, false);
    }

    /** The same with everything that may be left out. */
    public static Optional<Object> wholeBody(String address) {
        return body(address, true);
    }

    private static Optional<Object> body(String address, boolean whole) {
        if (!(at(address).get("requestBody") instanceof Map<?, ?> body)) return Optional.empty();
        Map<String, Object> content = map(resolve(map(body)), "content");
        return content.containsKey("application/json")
                ? Optional.of(made(map(map(content.get("application/json")).get("schema")), whole))
                : Optional.empty();
    }

    /** The names that may stand behind the question mark. */
    public static List<String> questions(String address) {
        if (!(at(address).get("parameters") instanceof List<?> all)) return List.of();
        return all.stream()
                .map(p -> resolve(map(p)))
                .filter(p -> "query".equals(p.get("in")))
                .map(p -> String.valueOf(p.get("name")))
                .toList();
    }

    /** What has to stand behind the question mark, for example `?form=AAS`. Mostly nothing. */
    public static String question(String address) {
        if (!(at(address).get("parameters") instanceof List<?> all)) return "";
        String asked =
                all.stream()
                        .map(p -> resolve(map(p)))
                        .filter(p -> "query".equals(p.get("in")))
                        .filter(p -> Boolean.TRUE.equals(p.get("required")))
                        .map(p -> p.get("name") + "=" + made(map(p.get("schema")), false))
                        .collect(Collectors.joining("&"));
        return asked.isEmpty() ? "" : "?" + asked;
    }

    /** A value that fits: only what has to be there, or everything (`whole`). */
    private static Object made(Map<String, Object> schema, boolean whole) {
        Map<String, Object> rule = resolve(schema);
        for (String several : List.of("oneOf", "anyOf"))
            if (rule.get(several) instanceof List<?> choices)
                return made(map(choices.get(0)), whole);
        if (rule.get("allOf") instanceof List<?> all) {
            Map<String, Object> together = new LinkedHashMap<>();
            for (Object one : all) together.putAll(map(made(map(one), whole)));
            return together;
        }
        if (rule.get("enum") instanceof List<?> allowed) return allowed.get(0);
        Object type = rule.get("type") instanceof List<?> list ? list.get(0) : rule.get("type");
        int least = rule.get("minItems") instanceof Integer n ? n : whole ? 1 : 0;
        return switch (String.valueOf(type)) {
            case "string" -> word(rule);
            case "boolean" -> true;
            case "integer", "number" -> rule.getOrDefault("minimum", 1);
            case "array" ->
                    IntStream.range(0, least)
                            .mapToObj(i -> made(map(rule.get("items")), whole))
                            .toList();
            default -> {
                Map<String, Object> known = map(rule.getOrDefault("properties", Map.of()));
                Map<String, Object> filled = new LinkedHashMap<>();
                List<?> needed = rule.get("required") instanceof List<?> all ? all : List.of();
                known.forEach((name, one) -> {
                    if (whole || needed.contains(name)) filled.put(name, made(map(one), whole));
                });
                yield filled;
            }
        };
    }

    private static String word(Map<String, Object> rule) {
        String made =
                switch (String.valueOf(rule.get("format"))) {
                    case "uuid" -> UUID.randomUUID().toString();
                    case "date-time" -> "2026-01-05T08:00:00Z";
                    case "date" -> "2026-01-05";
                    case "email" -> "somebody@test.invalid";
                    case "uri" -> "https://test.invalid/";
                    default -> null;
                };
        if (made != null) return made;
        int least = rule.get("minLength") instanceof Integer n ? n : 1;
        if (!(rule.get("pattern") instanceof String pattern)) return "w".repeat(Math.max(3, least));
        for (String word :
                List.of("QA", "QAR", "A1", "2026-01", "7440-48-4", "0".repeat(26), "0".repeat(64)))
            if (word.matches(pattern)) return word;
        throw new IllegalStateException("Add a word for the pattern " + pattern);
    }

    private static Map<String, Object> at(String address) {
        String[] parts = address.split(" ");
        return map(map(map(ROOT, "paths").get(parts[1])).get(parts[0].toLowerCase()));
    }

    /** Returns every difference between an answer and the contract. An empty list means that they agree. */
    public static List<String> differences(
            String method, String path, int status, String type, JsonNode body) {
        String bare = path.replaceFirst("\\?.*", "");
        Map<String, Object> operation = operation(method, bare);
        if (operation == null) return List.of(method + " " + bare + " is not in the contract");
        Object answer = map(operation, "responses").get(String.valueOf(status));
        if (answer == null && status == 500) return List.of("The answer was 500: " + body);
        if (answer == null)
            return List.of(
                    "%s %s may answer %s, but it was %d: %s"
                            .formatted(
                                    method,
                                    bare,
                                    new TreeSet<>(map(operation, "responses").keySet()),
                                    status,
                                    body));
        Map<String, Object> content = map(resolve(map(answer)).getOrDefault("content", Map.of()));
        if (content.isEmpty())
            return body == null
                    ? List.of()
                    : List.of("There should be no body, but there is " + body);
        String plain = type == null ? "" : type.replaceFirst(";.*", "").strip();
        if (!content.containsKey(plain))
            return List.of("The type should be " + content.keySet() + ", but it is " + type);
        if (!plain.endsWith("json")) return List.of();
        List<String> found = new ArrayList<>();
        check(map(map(content.get(plain)).get("schema")), body, "answer", found);
        return found;
    }

    private static Map<String, Object> operation(String method, String path) {
        String[] asked = path.split("/");
        for (var entry : map(ROOT, "paths").entrySet()) {
            String[] known = entry.getKey().split("/");
            boolean same = known.length == asked.length;
            for (int i = 0; same && i < known.length; i++)
                same = known[i].startsWith("{") || known[i].equals(asked[i]);
            if (same && map(entry.getValue()).containsKey(method.toLowerCase()))
                return map(map(entry.getValue()).get(method.toLowerCase()));
        }
        return null;
    }

    private static void check(
            Map<String, Object> schema, JsonNode value, String where, List<String> found) {
        Map<String, Object> rule = resolve(schema);
        for (String several : List.of("oneOf", "anyOf"))
            if (rule.get(several) instanceof List<?> choices) {
                List<String> why = new ArrayList<>();
                for (Object choice : choices) {
                    List<String> one = new ArrayList<>();
                    check(map(choice), value, where, one);
                    if (one.isEmpty()) return;
                    why.addAll(one);
                }
                found.add(where + " fits none of its forms: " + why);
                return;
            }
        if (rule.get("allOf") instanceof List<?> all)
            for (Object one : all) check(map(one), value, where, found);
        if (value == null || value.isMissingNode()) {
            found.add(where + " is missing");
            return;
        }
        Object type = rule.get("type");
        List<?> types =
                type instanceof List<?> list ? list : type == null ? List.of() : List.of(type);
        if (!types.isEmpty() && types.stream().noneMatch(t -> is(String.valueOf(t), value))) {
            found.add(where + " should be " + types + ", but it is " + value);
            return;
        }
        if (value.isNull()) return;
        if (rule.get("enum") instanceof List<?> allowed && !allowed.contains(plain(value)))
            found.add(where + " is " + value + " and not one of " + allowed);
        if (value.isString()) text(rule, value.stringValue(), where, found);
        if (value.isNumber()) number(rule, value.decimalValue(), where, found);
        if (value.isArray() && rule.get("items") != null)
            for (int i = 0; i < value.size(); i++)
                check(map(rule.get("items")), value.get(i), where + "[" + i + "]", found);
        if (value.isObject()) object(rule, value, where, found);
    }

    private static void object(
            Map<String, Object> rule, JsonNode value, String where, List<String> found) {
        Map<String, Object> known = map(rule.getOrDefault("properties", Map.of()));
        if (rule.get("required") instanceof List<?> needed)
            for (Object name : needed)
                if (!value.has(String.valueOf(name))) found.add(where + "." + name + " is missing");
        for (var entry : value.properties()) {
            String at = where + "." + entry.getKey();
            if (known.containsKey(entry.getKey()))
                check(map(known.get(entry.getKey())), entry.getValue(), at, found);
            else if (Boolean.FALSE.equals(rule.get("additionalProperties")))
                found.add(at + " is not in the contract");
            else if (rule.get("additionalProperties") instanceof Map<?, ?> each)
                check(map(each), entry.getValue(), at, found);
        }
    }

    private static void text(
            Map<String, Object> rule, String value, String where, List<String> found) {
        if (rule.get("pattern") instanceof String pattern
                && !value.matches("(?s).*(?:" + pattern + ").*"))
            found.add(where + " is \"" + value + "\" and does not match " + pattern);
        if (rule.get("maxLength") instanceof Integer most && value.length() > most)
            found.add(where + " is longer than " + most);
        if (rule.get("minLength") instanceof Integer least && value.length() < least)
            found.add(where + " is shorter than " + least);
        try {
            switch (String.valueOf(rule.get("format"))) {
                case "uuid" -> UUID.fromString(value);
                case "date-time" -> Instant.parse(value);
                case "date" -> LocalDate.parse(value);
                default -> {}
            }
        } catch (RuntimeException wrong) {
            found.add(where + " is \"" + value + "\" and no " + rule.get("format"));
        }
    }

    private static void number(
            Map<String, Object> rule, BigDecimal value, String where, List<String> found) {
        if (rule.get("minimum") instanceof Number least
                && value.compareTo(new BigDecimal(least.toString())) < 0)
            found.add(where + " is " + value + " and below " + least);
        if (rule.get("maximum") instanceof Number most
                && value.compareTo(new BigDecimal(most.toString())) > 0)
            found.add(where + " is " + value + " and above " + most);
    }

    private static boolean is(String type, JsonNode value) {
        return switch (type) {
            case "null" -> value.isNull();
            case "object" -> value.isObject();
            case "array" -> value.isArray();
            case "string" -> value.isString();
            case "boolean" -> value.isBoolean();
            case "number" -> value.isNumber();
            case "integer" -> value.isIntegralNumber();
            default -> false;
        };
    }

    private static Object plain(JsonNode value) {
        return value.isString()
                ? value.stringValue()
                : value.isIntegralNumber() ? value.intValue() : value;
    }

    private static Map<String, Object> resolve(Map<String, Object> node) {
        Map<String, Object> at = node;
        while (at.get("$ref") instanceof String reference) {
            Map<String, Object> next = ROOT;
            for (String step : reference.substring(2).split("/")) next = map(next.get(step));
            at = next;
        }
        return at;
    }

    private static Map<String, Object> map(Map<String, Object> from, String key) {
        return map(from.get(key));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> map(Object value) {
        return (Map<String, Object>) value;
    }
}
