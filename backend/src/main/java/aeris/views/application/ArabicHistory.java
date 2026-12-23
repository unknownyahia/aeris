package aeris.views.application;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Says what happened with a noun ("putting in") and not with a verb ("was put in"): in Arabic, a verb would have to know
 * whether a battery or a motor is meant.
 */
final class ArabicHistory implements HistorySentence {
    private static final Locale ARABIC = Locale.of("ar");
    private static final DateTimeFormatter DAY = DateTimeFormatter.ofPattern("d MMMM uuuu", ARABIC);
    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("MMMM uuuu", ARABIC);

    @Override
    public String of(String type, HistoryFacts f, boolean ofDrone) {
        String part = ofDrone ? own(f.text("part")) : "";
        return switch (type) {
            case "DRONE_REGISTERED" -> "التسجيل";
            case "REGISTERED" ->
                    f.has("numbers")
                            ? "التسجيل بالرقم "
                                    + own(f.text("numbers"))
                                    + (f.has("twice")
                                            ? "، وتحمله قطعة أخرى أيضًا" + after(f, "twice")
                                            : "")
                            : "التسجيل دون رقم" + after(f, "without");
            case "COMPONENT_INSTALLED" ->
                    ofDrone
                            ? place(f) + ": تركيب " + part(f, "in", "قطعة جديدة")
                            : "التركيب في " + drone(f);
            case "COMPONENT_REMOVED" ->
                    (ofDrone
                                    ? place(f) + ": إخراج " + part(f, "out", "القطعة القديمة")
                                    : "الإخراج من " + drone(f))
                            + reason(f);
            case "COMPONENT_REPLACED" ->
                    place(f)
                            + ": إخراج "
                            + part(f, "out", "القطعة القديمة")
                            + "، وتركيب "
                            + part(f, "in", "قطعة جديدة")
                            + reason(f);
            case "MAINTENANCE_RECORDED" -> f.text("description");
            case "CAPACITY_TEST" -> test(f, ofDrone ? "اختبار " + part : "اختبار السعة");
            case "RESISTANCE_TEST" -> test(f, ofDrone ? "اختبار " + part : "اختبار المقاومة");
            case "INSPECTION" -> (ofDrone ? "معاينة " + part : "معاينة") + after(f, "note");
            case "FLIGHT_SUMMARY" ->
                    (f.is("simulated") ? "رحلة محاكاة" : "رحلة")
                            + (ofDrone ? " مع " + part : "")
                            + (f.has("minutes") ? " مدتها " + minutes(f.whole("minutes")) : "")
                            + (f.has("charge")
                                    ? "، استهلكت " + own(f.whole("charge") + "%") + " من الشحن"
                                    : "")
                            + after(f, "note");
            case "TEST_TAKEN_BACK" ->
                    (ofDrone ? part + ": " : "")
                            + "سحب اختبار "
                            + DAY.format(f.day("of"))
                            + (f.has("moved") ? ". وهو يخصّ " + own(f.text("moved")) : "")
                            + reason(f);
            case "MAKER_DATA" -> "بيانات من الشركة المصنّعة" + after(f, "note");
            case "OWNER_CHANGED" -> "البيع إلى " + own(f.text("to")) + reason(f);
            case "HOLDER_CHANGED" ->
                    (f.is("back")
                                    ? "العودة من " + own(f.text("from"))
                                    : "التسليم إلى " + own(f.text("to")))
                            + reason(f);
            case "SHARED" ->
                    "المشاركة مع "
                            + own(f.text("to"))
                            + " حتى "
                            + DAY.format(f.day("until"))
                            + reason(f);
            case "SHARING_ENDED" -> "انتهاء المشاركة مع " + own(f.text("to"));
            case "NUMBER_RECORDED" ->
                    ("ELECTRONICS_ID".equals(f.text("scheme"))
                                    ? "تسجيل رقم الإلكترونيات "
                                    : "تسجيل الرقم ")
                            + own(f.text("number"))
                            + reason(f);
            case "NUMBER_CHANGED" -> {
                String number = own(f.text("number"));
                yield switch (f.text("status")) {
                            case "UNREADABLE" -> "لم يعد الرقم " + number + " مقروءًا";
                            case "REPLACED" -> "استُبدل الرقم " + number;
                            case "WRONG" -> "كُتب الرقم " + number + " خطأً";
                            case "DISPUTED" -> "الرقم " + number + " على قطعتين";
                            default -> "عاد الرقم " + number + " معتمدًا";
                        }
                        + reason(f);
            }
            case "LABEL_REPLACED" -> "ملصق جديد، والقديم لم يعد يفتح شيئًا" + reason(f);
            case "CODE_CHANGED" -> "رمز جديد. كان قبل ذلك " + own(f.text("code"));
            case "ELECTRONICS_REPLACED" ->
                    "إلكترونيات جديدة بعد "
                            + ("false".equals(f.text("exact")) ? "ما لا يقل عن " : "")
                            + counted(f.whole("cycles"), "دورة واحدة", "دورتين", "دورات", "دورة")
                            + reason(f);
            case "FACTS_CHANGED" -> facts(f.changes());
            case "DECIDED" -> "القرار: " + route(f.text("route")) + reason(f);
            case "OUTCOME" ->
                    switch (f.text("outcome")) {
                                case "AS_EXPECTED" -> "سار القرار كما كان متوقعًا";
                                case "BETTER" -> "كانت نتيجة القرار أفضل من المتوقع";
                                case "WORSE" -> "كانت نتيجة القرار أسوأ من المتوقع";
                                case "FAILED_IN_USE" -> "تعطّل أثناء الاستخدام";
                                default -> "لم يُنفَّذ القرار";
                            }
                            + reason(f);
            case "OPINION" ->
                    "رأي آخر" + (f.has("route") ? ": " + route(f.text("route")) : "") + reason(f);
            case "RETIRED" -> "الإخراج من الخدمة";
            case "DRONE_CODE" ->
                    "رمز جديد "
                            + own(f.text("after"))
                            + ". كان قبل ذلك "
                            + own(f.text("before"))
                            + reason(f);
            case "DRONE_NUMBER" ->
                    "الرقم هو "
                            + own(f.text("after"))
                            + "، وليس "
                            + own(f.text("before"))
                            + reason(f);
            case "DRONE_FLEET" ->
                    !f.has("after")
                            ? "الإخراج من الأسطول " + own(f.text("before"))
                            : f.has("before")
                                    ? "النقل من "
                                            + own(f.text("before"))
                                            + " إلى "
                                            + own(f.text("after"))
                                    : "الإضافة إلى الأسطول " + own(f.text("after"));
            case "DRONE_OUT_OF_USE" -> "الإخراج من الخدمة" + reason(f);
            case "DRONE_BACK_IN_USE" -> "العودة إلى الخدمة" + reason(f);
            case "SETTING" -> setting(f);
            default -> "تغيير";
        };
    }

    @Override
    public String inShort(String event, String place) {
        return switch (event) {
            case "DRONE_REGISTERED" -> "التسجيل";
            case "COMPONENT_INSTALLED" -> "تركيب " + named(place);
            case "COMPONENT_REPLACED" -> "تبديل " + named(place);
            case "COMPONENT_REMOVED" -> "إخراج " + named(place);
            case "CODE" -> "رمز جديد";
            case "NUMBER" -> "تصحيح الرقم";
            case "FLEET" -> "أسطول آخر";
            case "OUT_OF_USE" -> "خارج الخدمة";
            case "BACK_IN_USE" -> "العودة إلى الخدمة";
            default -> "صيانة";
        };
    }

    private static String setting(HistoryFacts f) {
        String name = own(f.text("name"));
        String after = f.text("after");
        String before = f.text("before");
        return switch (f.text("field")) {
            case "ROLE" ->
                    !f.has("before")
                            ? "انضمام " + name + " إلى المؤسسة. الدور: " + role(after)
                            : !f.has("after")
                                    ? "انتهاء وصول "
                                            + name
                                            + " إلى المؤسسة. الدور قبل ذلك: "
                                            + role(before)
                                    : "الدور الجديد لـ "
                                            + name
                                            + ": "
                                            + role(after)
                                            + ". قبل ذلك: "
                                            + role(before);
            case "FLEETS" ->
                    "ما يظهر لـ "
                            + name
                            + ": "
                            + fleets(f, "after")
                            + ". قبل ذلك: "
                            + fleets(f, "before");
            case "NAME", "TYPE_CODE" ->
                    switch (f.text("about")) {
                                case "ORGANISATION" -> "الاسم الجديد للمؤسسة: ";
                                case "FLEET" -> "الاسم الجديد للأسطول: ";
                                case "PART_TYPE" -> "الاسم الجديد لنوع القطعة: ";
                                default -> "الاسم الجديد لطراز الطائرة: ";
                            }
                            + own(after)
                            + ". قبل ذلك: "
                            + own(before);
            case "MANUFACTURER_PART_NUMBER" ->
                    name + ": رقم الشركة المصنّعة " + own(after) + ". قبل ذلك: " + own(before);
            case "MAKER", "MANUFACTURER" ->
                    name + ": الشركة المصنّعة " + own(after) + ". قبل ذلك: " + own(before);
            case "PLACES" ->
                    name
                            + (f.has("after")
                                    ? ": أماكن جديدة، " + places(after)
                                    : ": أماكن أُزيلت، " + places(before));
            case "PARTNER_CODE" -> "رمز شريك جديد. القديم لم يعد يؤدي إلى شيء";
            case "NEW" ->
                    switch (f.text("about")) {
                                case "FLEET" -> "أسطول جديد: ";
                                case "DEVICE" -> "جهاز اختبار جديد: ";
                                case "DRONE_MODEL" -> "طراز طائرة جديد: ";
                                default -> "طراز بطارية جديد: ";
                            }
                            + name;
            case "CALIBRATION_REFERENCE" ->
                    name
                            + ": شهادة المعايرة "
                            + own(after)
                            + (before.isEmpty() ? "" : ". قبل ذلك: " + own(before));
            case "CALIBRATED_UNTIL" ->
                    name
                            + ": المعايرة سارية حتى "
                            + DAY.format(LocalDate.parse(after))
                            + (before.isEmpty()
                                    ? ""
                                    : ". قبل ذلك: حتى " + DAY.format(LocalDate.parse(before)));
            case "ACTIVE" -> ("true".equals(after) ? "العودة إلى استخدام " : "إيقاف ") + name;
            case "CHECKED_BY" -> "الاختبارات بالطريقة " + name + " معتمدة. راجعها " + own(after);
            default -> "قيم جديدة لطراز البطارية " + name;
        };
    }

    private static String role(String role) {
        return switch (role) {
            case "OWNER" -> "المالك";
            case "FLEET_MANAGER" -> "مدير الأسطول";
            case "TECHNICIAN" -> "الفني";
            case "ASSESSOR" -> "المقيّم";
            default -> "المدقّق";
        };
    }

    private static String fleets(HistoryFacts f, String which) {
        return f.has(which) ? own(f.text(which)) + " فقط" : "كل الأساطيل";
    }

    private static String places(String names) {
        return Stream.of(names.split("; "))
                .map(ArabicHistory::named)
                .collect(Collectors.joining("، "));
    }

    private static String test(HistoryFacts f, String what) {
        String value =
                own(f.measured())
                        + (f.has("percent") ? "، تبقّى " + own(f.whole("percent") + "%") : "")
                        + (f.is("simulated") ? "، محاكاة" : "");
        return f.has("corrects")
                ? "تصحيح اختبار " + DAY.format(f.day("corrects")) + ": " + value + reason(f)
                : what
                        + ": "
                        + value
                        + (f.is("corrected") ? ". صُحّح لاحقًا" : "")
                        + (f.is("withdrawn") ? ". سُحب لاحقًا" : "");
    }

    private static String minutes(long minutes) {
        return minutes == 0
                ? "أقل من دقيقة"
                : counted(minutes, "دقيقة واحدة", "دقيقتان", "دقائق", "دقيقة");
    }

    /** Arabic has a word for one, for two, for three to ten, and for more. */
    private static String counted(long n, String one, String two, String few, String many) {
        if (n == 1) return one;
        if (n == 2) return two;
        return n + " " + (n % 100 >= 3 && n % 100 <= 10 ? few : many);
    }

    private static final Map<String, String> NAMES =
            Map.of(
                    "manufactured_month", "شهر الصنع",
                    "manufactured_place", "مكان الصنع",
                    "batch_code", "الدفعة",
                    "first_used_on", "أول استخدام",
                    "eu_status", "الحالة في الاتحاد الأوروبي");

    private static String facts(List<HistoryFacts.Change> changes) {
        if (changes.isEmpty()) return "حُفظت بيانات البطارية";
        return changes.stream()
                .map(c -> {
                    String name = NAMES.get(c.name()) + " ";
                    if (c.now() == null) return "إزالة " + name + fact(c.name(), c.before());
                    return name
                            + fact(c.name(), c.now())
                            + (c.before() == null ? "" : "، وليس " + fact(c.name(), c.before()));
                })
                .collect(Collectors.joining("؛ ", "بيانات البطارية: ", ""));
    }

    private static String fact(String name, String value) {
        return switch (name) {
            case "manufactured_month" -> MONTH.format(LocalDate.parse(value));
            case "first_used_on" -> DAY.format(LocalDate.parse(value));
            case "eu_status" ->
                    switch (value) {
                        case "ORIGINAL" -> "أصلية";
                        case "REUSED" -> "أُعيد استخدامها للغرض نفسه";
                        case "REPURPOSED" -> "حُوّلت إلى غرض آخر";
                        case "REMANUFACTURED" -> "أُعيد تصنيعها كالجديدة";
                        default -> "نفاية";
                    };
            default -> own(value);
        };
    }

    private static String route(String route) {
        return switch (route) {
            case "KEEP" -> "الاستمرار في استخدامها";
            case "TEST_AGAIN" -> "إعادة الاختبار";
            case "REUSE" -> "استخدامها لغرض آخر";
            case "REPAIR" -> "الإصلاح";
            case "REFURBISH" -> "التجديد";
            case "HARVEST" -> "الاستفادة من أجزائها";
            default -> "إعادة التدوير";
        };
    }

    private static final Pattern PLACE = Pattern.compile("(Battery|Motor)(?: (\\d+))?(?:,.*)?");

    /** AERIS itself gives the places of a drone their names, so it knows them in Arabic too. */
    private static String named(String place) {
        Matcher known = PLACE.matcher(place);
        if (!known.matches()) return own(HistorySentence.shortPlace(place));
        return ("Battery".equals(known.group(1)) ? "البطارية" : "المحرّك")
                + (known.group(2) == null ? "" : " " + known.group(2));
    }

    private static String place(HistoryFacts f) {
        return f.has("slot") ? named(f.text("slot")) : "قطعة";
    }

    private static String part(HistoryFacts f, String which, String otherwise) {
        return f.has(which) ? own(f.text(which)) : otherwise;
    }

    private static String drone(HistoryFacts f) {
        return f.has("drone") ? own(f.text("drone")) : "طائرة لدى مؤسسة أخرى";
    }

    private static String after(HistoryFacts f, String name) {
        String said = f.said(name);
        return said.isEmpty() ? "" : ". " + own(said);
    }

    private static String reason(HistoryFacts f) {
        return after(f, "reason");
    }

    /**
     * A name, a code or a value keeps its own direction in the middle of an Arabic line (Unicode, annex 9). The website does
     * the same in `src/text/ar.ts`.
     */
    private static String own(String words) {
        return "\u2068" + words + "\u2069";
    }
}
