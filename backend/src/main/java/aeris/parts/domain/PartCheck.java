package aeris.parts.domain;

import static aeris.shared.ErrorCode.*;

import aeris.parts.api.BatteryUnit;
import aeris.parts.api.NumberScheme;
import aeris.parts.api.PartRegistry.NewNumber;
import aeris.parts.api.PartRegistry.NewPart;
import aeris.shared.Refusal.Mistake;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/** Can a part be registered like this? Finds every mistake at once, and asks no database. */
public final class PartCheck {
    public static final String BATTERY = "BATTERY";

    /** The first lithium packs for drones. Whatever is older has a typing mistake in its year. */
    private static final YearMonth OLDEST = YearMonth.of(1995, 1);

    private PartCheck() {}

    public static List<Mistake> mistakes(NewPart part, String category, LocalDate today) {
        List<Mistake> found = new ArrayList<>();
        if (part.identifiers().isEmpty() && blank(part.noNumberReason()))
            found.add(
                    new Mistake(
                            "noNumberReason",
                            VALUE_MISSING,
                            "Type the number of the part, or say why it has none."));
        Set<NumberScheme> seen = EnumSet.noneOf(NumberScheme.class);
        for (int i = 0; i < part.identifiers().size(); i++) {
            NewNumber number = part.identifiers().get(i);
            if (number.scheme() != NumberScheme.OTHER && !seen.add(number.scheme()))
                found.add(
                        new Mistake(
                                "identifiers." + i + ".scheme",
                                BAD_REQUEST,
                                "A part has one number of this kind. Leave one of the two out."));
            found.addAll(number(number, "identifiers." + i + "."));
        }
        if (part.battery() != null) found.addAll(facts(part.battery(), category, today));
        return found;
    }

    /** `at` is the place in the request, for example "identifiers.0." */
    public static List<Mistake> number(NewNumber number, String at) {
        List<Mistake> found = new ArrayList<>();
        // The same rule as in the database: spaces and dashes alone are nothing.
        if (number.value().codePoints().noneMatch(Character::isLetterOrDigit))
            found.add(
                    new Mistake(
                            at + "value",
                            BAD_REQUEST,
                            "A number needs at least one digit or letter."));
        if (number.disputed() && blank(number.note()))
            found.add(
                    new Mistake(
                            at + "note",
                            VALUE_MISSING,
                            "Say how you know that both parts carry this number."));
        return found;
    }

    public static List<Mistake> facts(BatteryUnit battery, String category, LocalDate today) {
        if (!BATTERY.equals(category))
            return List.of(
                    new Mistake("battery", WRONG_PART_CATEGORY, "Only a battery has these facts."));
        List<Mistake> found = new ArrayList<>();
        YearMonth made =
                battery.manufacturedMonth() == null
                        ? null
                        : YearMonth.parse(battery.manufacturedMonth());
        LocalDate used = battery.firstUsedOn();
        if (made != null && made.isAfter(YearMonth.from(today)))
            found.add(
                    new Mistake(
                            "battery.manufacturedMonth",
                            OUT_OF_RANGE,
                            "This month lies in the future."));
        else if (made != null && made.isBefore(OLDEST))
            found.add(
                    new Mistake(
                            "battery.manufacturedMonth",
                            OUT_OF_RANGE,
                            "No battery of a drone is that old. Check the year."));
        if (used != null && used.isAfter(today))
            found.add(
                    new Mistake(
                            "battery.firstUsedOn", OUT_OF_RANGE, "This day lies in the future."));
        else if (used != null && made != null && used.isBefore(made.atDay(1)))
            found.add(
                    new Mistake(
                            "battery.firstUsedOn",
                            OUT_OF_RANGE,
                            "The battery was made after this day. Check both."));
        else if (used != null && used.isBefore(OLDEST.atDay(1)))
            found.add(
                    new Mistake(
                            "battery.firstUsedOn",
                            OUT_OF_RANGE,
                            "No battery of a drone is that old. Check the year."));
        return found;
    }

    private static boolean blank(String text) {
        return text == null || text.isBlank();
    }
}
