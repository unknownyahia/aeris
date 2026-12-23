package aeris.views.application;

import aeris.shared.Days;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Says in one plain sentence what happened. `facts` holds the words and numbers of one line of a history. */
final class HistorySentence {
    private static final DateTimeFormatter DAY =
            DateTimeFormatter.ofPattern("d MMMM uuuu", Locale.ENGLISH);
    private static final DateTimeFormatter MONTH =
            DateTimeFormatter.ofPattern("MMMM uuuu", Locale.ENGLISH);

    private HistorySentence() {}

    /** `ofDrone` tells whose history it is: a drone names its parts, a part names its drones. */
    static String of(String type, Map<String, Object> facts, boolean ofDrone) {
        Facts f = new Facts(facts);
        return switch (type) {
            case "DRONE_REGISTERED" -> "Registered";
            case "REGISTERED" ->
                    f.has("numbers")
                            ? "Registered with the number "
                                    + f.text("numbers")
                                    + (f.has("twice")
                                            ? ", which another part carries too" + f.after("twice")
                                            : "")
                            : "Registered without a number" + f.after("without");
            case "COMPONENT_INSTALLED" ->
                    ofDrone
                            ? f.slot() + ": " + f.part("in", "a new one") + " in"
                            : "Put into " + f.drone();
            case "COMPONENT_REMOVED" ->
                    (ofDrone
                                    ? f.slot() + ": " + f.part("out", "the old one") + " out"
                                    : "Taken out of " + f.drone())
                            + f.reason();
            case "COMPONENT_REPLACED" ->
                    f.slot()
                            + ": "
                            + f.part("out", "the old one")
                            + " out, "
                            + f.part("in", "a new one")
                            + " in"
                            + f.reason();
            case "MAINTENANCE_RECORDED" -> f.text("description");
            case "CAPACITY_TEST" -> test(f, ofDrone, "Capacity test");
            case "RESISTANCE_TEST" -> test(f, ofDrone, "Resistance test");
            case "INSPECTION" ->
                    (ofDrone ? f.text("part") + " inspected" : "Inspection") + f.after("note");
            case "FLIGHT_SUMMARY" -> flight(f, ofDrone);
            case "TEST_TAKEN_BACK" ->
                    (ofDrone ? f.text("part") + ": test" : "Test")
                            + " of "
                            + DAY.format(Days.of(Instant.parse(f.text("of"))))
                            + " taken back"
                            + (f.has("moved") ? ". It belongs to " + f.text("moved") : "")
                            + f.reason();
            case "MAKER_DATA" -> "Data from the maker" + f.after("note");
            case "OWNER_CHANGED" -> "Sold to " + f.text("to") + f.reason();
            case "HOLDER_CHANGED" ->
                    ("true".equals(f.text("back"))
                                    ? "Back from " + f.text("from")
                                    : "Handed to " + f.text("to"))
                            + f.reason();
            case "SHARED" ->
                    "Shared with "
                            + f.text("to")
                            + " until "
                            + DAY.format(Days.of(Instant.parse(f.text("until"))))
                            + f.reason();
            case "SHARING_ENDED" -> "No longer shared with " + f.text("to");
            case "NUMBER_RECORDED" ->
                    ("ELECTRONICS_ID".equals(f.text("scheme"))
                                    ? "Number of the electronics "
                                    : "Number ")
                            + f.text("number")
                            + " recorded"
                            + f.reason();
            case "NUMBER_CHANGED" ->
                    "Number "
                            + f.text("number")
                            + switch (f.text("status")) {
                                case "UNREADABLE" -> " can no longer be read";
                                case "REPLACED" -> " was replaced";
                                case "WRONG" -> " was typed wrong";
                                case "DISPUTED" -> " is on two parts";
                                default -> " counts again";
                            }
                            + f.reason();
            case "LABEL_REPLACED" ->
                    "New label, and the old one opens nothing any more" + f.reason();
            case "CODE_CHANGED" -> "New code. Before, it was " + f.text("code");
            case "ELECTRONICS_REPLACED" ->
                    "New electronics after "
                            + ("false".equals(f.text("exact")) ? "at least " : "")
                            + f.text("cycles")
                            + " cycles"
                            + f.reason();
            case "FACTS_CHANGED" -> facts(f);
            case "DECIDED" -> "Decision: " + route(f.text("route")) + f.reason();
            case "OUTCOME" -> outcome(f.text("outcome")) + f.reason();
            case "OPINION" ->
                    "Another opinion"
                            + (f.has("route") ? ": " + route(f.text("route")) : "")
                            + f.reason();
            case "RETIRED" -> "Taken out of use";
            case "DRONE_CODE" ->
                    "New code "
                            + f.text("after")
                            + ". Before, it was "
                            + f.text("before")
                            + f.reason();
            case "DRONE_NUMBER" ->
                    "The number is "
                            + f.text("after")
                            + ", and not "
                            + f.text("before")
                            + f.reason();
            case "DRONE_FLEET" ->
                    !f.has("after")
                            ? "Taken out of the fleet " + f.text("before")
                            : f.has("before")
                                    ? "Moved from " + f.text("before") + " to " + f.text("after")
                                    : "Put into the fleet " + f.text("after");
            case "DRONE_OUT_OF_USE" -> "Taken out of use" + f.reason();
            case "DRONE_BACK_IN_USE" -> "In use again" + f.reason();
            default -> "Changed";
        };
    }

    private static String test(Facts f, boolean ofDrone, String what) {
        String value =
                f.number("value")
                        + (f.has("uncertainty") ? " ± " + f.number("uncertainty") : "")
                        + " "
                        + f.text("unit").replace("mOhm", "mΩ");
        String left =
                (f.has("percent") ? ", " + f.whole("percent") + "% left" : "")
                        + ("true".equals(f.text("simulated")) ? ", simulated" : "");
        if (f.has("corrects"))
            return "Correction of the test of "
                    + DAY.format(Days.of(Instant.parse(f.text("corrects"))))
                    + ": "
                    + value
                    + left
                    + f.reason();
        return (ofDrone ? f.text("part") + " tested: " : what + ": ")
                + value
                + left
                + ("true".equals(f.text("corrected")) ? ". Corrected later" : "")
                + ("true".equals(f.text("withdrawn")) ? ". Taken back later" : "");
    }

    private static String flight(Facts f, boolean ofDrone) {
        String what = "true".equals(f.text("simulated")) ? "Simulated flight" : "Flight";
        return (ofDrone ? what + " with " + f.text("part") : what)
                + (f.has("minutes") ? " of " + minutes(f.text("minutes")) : "")
                + (f.has("charge") ? ", " + f.whole("charge") + "% of the charge used" : "")
                + f.after("note");
    }

    private static String minutes(String value) {
        BigDecimal minutes = new BigDecimal(value).setScale(0, RoundingMode.HALF_UP);
        if (minutes.signum() == 0) return "less than a minute";
        return minutes.toPlainString() + (minutes.intValue() == 1 ? " minute" : " minutes");
    }

    /** The facts that a person changed: what each one is now, and what it was. */
    private static final Map<String, String> FACTS =
            Map.of(
                    "manufactured_month", "made in",
                    "manufactured_place", "made at",
                    "batch_code", "batch",
                    "first_used_on", "first used on",
                    "eu_status", "status in the EU:");

    private static String facts(Facts f) {
        List<String> said = new ArrayList<>();
        for (String name :
                List.of(
                        "manufactured_month",
                        "manufactured_place",
                        "batch_code",
                        "first_used_on",
                        "eu_status")) {
            if (!(f.all().get("changes") instanceof Map<?, ?> changes)
                    || !(changes.get(name) instanceof List<?> pair)) continue;
            Object before = pair.get(0);
            Object now = pair.get(1);
            // Every battery starts as "original". That is no news.
            if (before == null && "ORIGINAL".equals(now)) continue;
            said.add(
                    now == null
                            ? FACTS.get(name) + " " + fact(name, before) + " taken away"
                            : FACTS.get(name)
                                    + " "
                                    + fact(name, now)
                                    + (before == null ? "" : ", not " + fact(name, before)));
        }
        return said.isEmpty()
                ? "Facts about the battery saved"
                : "Facts about the battery: " + String.join("; ", said);
    }

    private static String fact(String name, Object value) {
        return switch (name) {
            case "manufactured_month" -> MONTH.format(LocalDate.parse(value.toString()));
            case "first_used_on" -> DAY.format(LocalDate.parse(value.toString()));
            case "eu_status" -> value.toString().toLowerCase(Locale.ROOT);
            default -> value.toString();
        };
    }

    private static String route(String route) {
        return switch (route) {
            case "KEEP" -> "keep using it";
            case "TEST_AGAIN" -> "test it again";
            case "REUSE" -> "reuse it elsewhere";
            case "REPAIR" -> "repair it";
            case "REFURBISH" -> "refurbish it";
            case "HARVEST" -> "take out the good parts";
            default -> "recycle it";
        };
    }

    private static String outcome(String outcome) {
        return switch (outcome) {
            case "AS_EXPECTED" -> "The decision turned out as expected";
            case "BETTER" -> "The decision turned out better than expected";
            case "WORSE" -> "The decision turned out worse than expected";
            case "FAILED_IN_USE" -> "It failed in use";
            default -> "The decision was not carried out";
        };
    }

    private record Facts(Map<String, Object> all) {
        boolean has(String name) {
            return all.get(name) != null;
        }

        String text(String name) {
            Object value = all.get(name);
            return value == null ? "" : value.toString().strip();
        }

        String slot() {
            // "Motor 3, back left" is long enough as "Motor 3" here.
            String slot = text("slot");
            return slot.isEmpty() ? "Part" : slot.split(",")[0];
        }

        String part(String which, String otherwise) {
            return has(which) ? text(which) : otherwise;
        }

        String drone() {
            return has("drone") ? text("drone") : "a drone of another organisation";
        }

        /** ". Voltage drops under load", with a capital letter and without a second full stop. */
        String after(String name) {
            String text = text(name).replaceAll("[.\\s]+$", "");
            return text.isEmpty()
                    ? ""
                    : ". " + text.substring(0, 1).toUpperCase(Locale.ROOT) + text.substring(1);
        }

        String reason() {
            return after("reason");
        }

        String number(String name) {
            BigDecimal value = new BigDecimal(text(name));
            return value.setScale(
                            Math.min(Math.max(value.stripTrailingZeros().scale(), 1), 3),
                            RoundingMode.HALF_UP)
                    .toPlainString();
        }

        String whole(String name) {
            return new BigDecimal(text(name)).setScale(0, RoundingMode.HALF_UP).toPlainString();
        }
    }
}
