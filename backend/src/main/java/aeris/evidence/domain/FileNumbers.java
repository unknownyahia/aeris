package aeris.evidence.domain;

import aeris.evidence.api.Import.Decimal;
import java.math.BigDecimal;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Numbers in a file. "34.2" and "34,2" say by themselves what they mean. "34,250" does not: it can be a little more than
 * 34, or more than thirty-four thousand. Then the other numbers of the file decide, and if they do not, a person.
 */
public final class FileNumbers {
    private static final Pattern WHOLE = Pattern.compile("[+-]?\\d+");
    private static final Pattern ONE_SIGN = Pattern.compile("([+-]?)(\\d*)([.,])(\\d+)");

    /** Groups of three with the same sign between them: 1,234,567 or 1 234 567 or 1'234, with or without a rest. */
    private static final Pattern GROUPS =
            Pattern.compile("[+-]?\\d{1,3}(?:([., '])\\d{3})(?:\\1\\d{3})*(?:([.,])\\d+)?");

    private FileNumbers() {}

    private static Decimal sign(String sign) {
        return sign.equals(".") ? Decimal.DOT : Decimal.COMMA;
    }

    /** Without the odd signs that Excel and web pages leave behind. */
    private static String plain(String cell) {
        return cell.strip()
                .replace('\u2212', '-')
                .replace('\u2019', '\'')
                .replaceAll("[\u00A0\u2009\u202F]", " ");
    }

    /** What this number says about the whole file, or nothing when it says nothing. */
    public static Decimal says(String cell) {
        String number = plain(cell);
        Matcher one = ONE_SIGN.matcher(number);
        if (one.matches()) return mayBeThousands(one) ? null : sign(one.group(3));
        Matcher groups = GROUPS.matcher(number);
        if (!groups.matches()) return null;
        char between = groups.group(1).charAt(0);
        if (groups.group(2) != null)
            return groups.group(2).charAt(0) == between ? null : sign(groups.group(2));
        // 1,234,567: the comma stands there twice, so it cannot be the other sign.
        return switch (between) {
            case '.' -> Decimal.COMMA;
            case ',' -> Decimal.DOT;
            default -> null;
        };
    }

    /** One to three digits, then exactly three more: 34,250. "0,250" and "1234,500" are clear. */
    private static boolean mayBeThousands(Matcher one) {
        String before = one.group(2);
        return one.group(4).length() == 3
                && !before.isEmpty()
                && before.length() <= 3
                && before.charAt(0) != '0';
    }

    /** Only the rest of the file, or a person, knows what this one means. */
    public static boolean isOpen(String cell) {
        Matcher one = ONE_SIGN.matcher(plain(cell));
        return one.matches() && mayBeThousands(one);
    }

    /** The number, or nothing when it is none. `decimal` decides only about an open one. */
    public static BigDecimal read(String cell, Decimal decimal) {
        String number = plain(cell);
        if (WHOLE.matcher(number).matches()) return new BigDecimal(number);
        Matcher one = ONE_SIGN.matcher(number);
        if (one.matches()) {
            boolean thousands =
                    mayBeThousands(one) && decimal != null && decimal != sign(one.group(3));
            return new BigDecimal(number.replace(one.group(3), thousands ? "" : "."));
        }
        Matcher groups = GROUPS.matcher(number);
        if (!groups.matches() || groups.group(1).equals(groups.group(2))) return null;
        String joined = number.replace(groups.group(1), "");
        return new BigDecimal(joined.replace(',', '.'));
    }
}
