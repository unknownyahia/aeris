package aeris.views.application;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

final class EnglishHistory implements HistorySentence {
    private static final DateTimeFormatter DAY =
            DateTimeFormatter.ofPattern("d MMMM uuuu", Locale.ENGLISH);
    private static final DateTimeFormatter MONTH =
            DateTimeFormatter.ofPattern("MMMM uuuu", Locale.ENGLISH);

    @Override
    public String of(String type, HistoryFacts f, boolean ofDrone) {
        String part = ofDrone ? f.text("part") : "";
        return switch (type) {
            case "DRONE_REGISTERED" -> "Registered";
            case "REGISTERED" ->
                    f.has("numbers")
                            ? "Registered with the number "
                                    + f.text("numbers")
                                    + (f.has("twice")
                                            ? ", which another part carries too" + after(f, "twice")
                                            : "")
                            : "Registered without a number" + after(f, "without");
            case "COMPONENT_INSTALLED" ->
                    ofDrone
                            ? place(f) + ": " + part(f, "in", "a new one") + " in"
                            : "Put into " + drone(f);
            case "COMPONENT_REMOVED" ->
                    (ofDrone
                                    ? place(f) + ": " + part(f, "out", "the old one") + " out"
                                    : "Taken out of " + drone(f))
                            + reason(f);
            case "COMPONENT_REPLACED" ->
                    place(f)
                            + ": "
                            + part(f, "out", "the old one")
                            + " out, "
                            + part(f, "in", "a new one")
                            + " in"
                            + reason(f);
            case "MAINTENANCE_RECORDED" -> f.text("description");
            case "CAPACITY_TEST" -> test(f, ofDrone ? part + " tested" : "Capacity test");
            case "RESISTANCE_TEST" -> test(f, ofDrone ? part + " tested" : "Resistance test");
            case "INSPECTION" -> (ofDrone ? part + " inspected" : "Inspection") + after(f, "note");
            case "FLIGHT_SUMMARY" ->
                    (f.is("simulated") ? "Simulated flight" : "Flight")
                            + (ofDrone ? " with " + part : "")
                            + (f.has("minutes") ? " of " + minutes(f.whole("minutes")) : "")
                            + (f.has("charge")
                                    ? ", " + f.whole("charge") + "% of the charge used"
                                    : "")
                            + after(f, "note");
            case "TEST_TAKEN_BACK" ->
                    (ofDrone ? part + ": test" : "Test")
                            + " of "
                            + DAY.format(f.day("of"))
                            + " taken back"
                            + (f.has("moved") ? ". It belongs to " + f.text("moved") : "")
                            + reason(f);
            case "MAKER_DATA" -> "Data from the maker" + after(f, "note");
            case "OWNER_CHANGED" -> "Sold to " + f.text("to") + reason(f);
            case "HOLDER_CHANGED" ->
                    (f.is("back") ? "Back from " + f.text("from") : "Handed to " + f.text("to"))
                            + reason(f);
            case "SHARED" ->
                    "Shared with "
                            + f.text("to")
                            + " until "
                            + DAY.format(f.day("until"))
                            + reason(f);
            case "SHARING_ENDED" -> "No longer shared with " + f.text("to");
            case "NUMBER_RECORDED" ->
                    ("ELECTRONICS_ID".equals(f.text("scheme"))
                                    ? "Number of the electronics "
                                    : "Number ")
                            + f.text("number")
                            + " recorded"
                            + reason(f);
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
                            + reason(f);
            case "LABEL_REPLACED" ->
                    "New label, and the old one opens nothing any more" + reason(f);
            case "CODE_CHANGED" -> "New code. Before, it was " + f.text("code");
            case "ELECTRONICS_REPLACED" ->
                    "New electronics after "
                            + ("false".equals(f.text("exact")) ? "at least " : "")
                            + f.text("cycles")
                            + " cycles"
                            + reason(f);
            case "FACTS_CHANGED" -> facts(f.changes());
            case "DECIDED" -> "Decision: " + route(f.text("route")) + reason(f);
            case "OUTCOME" ->
                    switch (f.text("outcome")) {
                                case "AS_EXPECTED" -> "The decision turned out as expected";
                                case "BETTER" -> "The decision turned out better than expected";
                                case "WORSE" -> "The decision turned out worse than expected";
                                case "FAILED_IN_USE" -> "It failed in use";
                                default -> "The decision was not carried out";
                            }
                            + reason(f);
            case "OPINION" ->
                    "Another opinion"
                            + (f.has("route") ? ": " + route(f.text("route")) : "")
                            + reason(f);
            case "RETIRED" -> "Taken out of use";
            case "DRONE_CODE" ->
                    "New code "
                            + f.text("after")
                            + ". Before, it was "
                            + f.text("before")
                            + reason(f);
            case "DRONE_NUMBER" ->
                    "The number is "
                            + f.text("after")
                            + ", and not "
                            + f.text("before")
                            + reason(f);
            case "DRONE_FLEET" ->
                    !f.has("after")
                            ? "Taken out of the fleet " + f.text("before")
                            : f.has("before")
                                    ? "Moved from " + f.text("before") + " to " + f.text("after")
                                    : "Put into the fleet " + f.text("after");
            case "DRONE_OUT_OF_USE" -> "Taken out of use" + reason(f);
            case "DRONE_BACK_IN_USE" -> "In use again" + reason(f);
            case "SETTING" -> setting(f);
            default -> "Changed";
        };
    }

    @Override
    public String inShort(String event, String place) {
        return switch (event) {
            case "DRONE_REGISTERED" -> "Registered";
            case "COMPONENT_INSTALLED" -> place + " put in";
            case "COMPONENT_REPLACED" -> place + " swapped";
            case "COMPONENT_REMOVED" -> place + " taken out";
            case "CODE" -> "New code";
            case "NUMBER" -> "Number put right";
            case "FLEET" -> "Another fleet";
            case "OUT_OF_USE" -> "Out of use";
            case "BACK_IN_USE" -> "In use again";
            default -> "Maintenance";
        };
    }

    /** What is different in an organisation: `field` says what, and `name` where. */
    private static String setting(HistoryFacts f) {
        String name = f.text("name");
        String after = f.text("after");
        String before = f.text("before");
        return switch (f.text("field")) {
            case "ROLE" ->
                    !f.has("before")
                            ? name + " belongs to the organisation now, as " + role(after)
                            : !f.has("after")
                                    ? name + " has no access any more. Before: " + role(before)
                                    : name + " is " + role(after) + " now. Before: " + role(before);
            case "FLEETS" ->
                    name + " sees " + fleets(f, "after") + " now. Before: " + fleets(f, "before");
            case "NAME", "TYPE_CODE" ->
                    "The " + thing(f) + " is called " + after + " now. Before: " + before;
            case "MAKER", "MANUFACTURER" ->
                    name + ": the maker is " + after + ". Before: " + before;
            case "MANUFACTURER_PART_NUMBER" ->
                    name + ": number of the maker " + after + ". Before: " + before;
            case "PLACES" ->
                    name + (f.has("after") ? ": new places, " + after : ": places gone, " + before);
            case "PARTNER_CODE" -> "New partner code. The old one leads nowhere any more";
            case "NEW" -> "New " + thing(f) + ": " + name;
            case "CALIBRATION_REFERENCE" ->
                    name
                            + ": certificate "
                            + after
                            + (before.isEmpty() ? "" : ". Before: " + before);
            case "CALIBRATED_UNTIL" ->
                    name
                            + ": calibrated until "
                            + DAY.format(LocalDate.parse(after))
                            + (before.isEmpty()
                                    ? ""
                                    : ". Before: until " + DAY.format(LocalDate.parse(before)));
            case "ACTIVE" ->
                    name + ("true".equals(after) ? " is in use again" : " is switched off");
            case "CHECKED_BY" ->
                    "Tests with the method " + name + " count. " + after + " has checked it";
            default -> "New values for the battery model " + name;
        };
    }

    private static String thing(HistoryFacts f) {
        return switch (f.text("about")) {
            case "ORGANISATION" -> "organisation";
            case "FLEET" -> "fleet";
            case "DEVICE" -> "test device";
            case "DRONE_MODEL" -> "drone model";
            case "PART_TYPE" -> "part type";
            default -> "battery model";
        };
    }

    private static String role(String role) {
        return switch (role) {
            case "OWNER" -> "owner";
            case "FLEET_MANAGER" -> "fleet manager";
            case "TECHNICIAN" -> "technician";
            case "ASSESSOR" -> "assessor";
            default -> "auditor";
        };
    }

    private static String fleets(HistoryFacts f, String which) {
        return f.has(which) ? "only " + f.text(which) : "all fleets";
    }

    private static String test(HistoryFacts f, String what) {
        String value =
                f.measured()
                        + (f.has("percent") ? ", " + f.whole("percent") + "% left" : "")
                        + (f.is("simulated") ? ", simulated" : "");
        return f.has("corrects")
                ? "Correction of the test of "
                        + DAY.format(f.day("corrects"))
                        + ": "
                        + value
                        + reason(f)
                : what
                        + ": "
                        + value
                        + (f.is("corrected") ? ". Corrected later" : "")
                        + (f.is("withdrawn") ? ". Taken back later" : "");
    }

    private static String minutes(long minutes) {
        return minutes == 0
                ? "less than a minute"
                : minutes + (minutes == 1 ? " minute" : " minutes");
    }

    private static final Map<String, String> NAMES =
            Map.of(
                    "manufactured_month", "made in",
                    "manufactured_place", "made at",
                    "batch_code", "batch",
                    "first_used_on", "first used on",
                    "eu_status", "status in the EU:");

    private static String facts(List<HistoryFacts.Change> changes) {
        if (changes.isEmpty()) return "Facts about the battery saved";
        return changes.stream()
                .map(c -> {
                    String name = NAMES.get(c.name()) + " ";
                    if (c.now() == null) return name + fact(c.name(), c.before()) + " taken away";
                    return name
                            + fact(c.name(), c.now())
                            + (c.before() == null ? "" : ", not " + fact(c.name(), c.before()));
                })
                .collect(Collectors.joining("; ", "Facts about the battery: ", ""));
    }

    private static String fact(String name, String value) {
        return switch (name) {
            case "manufactured_month" -> MONTH.format(LocalDate.parse(value));
            case "first_used_on" -> DAY.format(LocalDate.parse(value));
            case "eu_status" -> value.toLowerCase(Locale.ROOT);
            default -> value;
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

    private static String place(HistoryFacts f) {
        return f.has("slot") ? HistorySentence.shortPlace(f.text("slot")) : "Part";
    }

    private static String part(HistoryFacts f, String which, String otherwise) {
        return f.has(which) ? f.text(which) : otherwise;
    }

    private static String drone(HistoryFacts f) {
        return f.has("drone") ? f.text("drone") : "a drone of another organisation";
    }

    /** ". Voltage drops under load", with a capital letter. */
    private static String after(HistoryFacts f, String name) {
        String said = f.said(name);
        return said.isEmpty()
                ? ""
                : ". " + said.substring(0, 1).toUpperCase(Locale.ROOT) + said.substring(1);
    }

    private static String reason(HistoryFacts f) {
        return after(f, "reason");
    }
}
