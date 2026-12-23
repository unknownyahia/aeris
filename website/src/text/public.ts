/** What a stranger reads who scans a label, in two languages from the first day. */
const en = {
  title: "What the maker says",
  whats: { BATTERY: "Rechargeable battery", MOTOR: "Motor", OTHER: "Part of a drone" },
  says: "This is what the maker says",
  more: "How much is left in this one battery is visible only to people whom its owner lets in.",
  morePart: "What happened to this one part is visible only to people whom its owner lets in.",
  retired: "This battery is no longer in use. Do not charge it. Bring it to a collection point.",
  retiredPart: "This part is no longer in use. Do not put it into a drone.",
  documents: {
    DECLARATION_OF_CONFORMITY: "EU declaration of conformity",
    DUE_DILIGENCE: "Where its raw materials come from",
    WASTE_INFORMATION: "How to return or recycle it",
  },
  signIn: "Sign in to see more",
  noAccess: (organisation: string) =>
    `${organisation} has no permission for this one. Its owner can share it with you.`,
  code: "Your partner code",
  elsewhere: (there: string, here: string) => `It belongs to ${there}, and you work for ${here} right now.`,
  open: (there: string) => `Open it for ${there}`,
  unknown: "This label is not in use",
  unknownWhat: "It was cancelled or never printed. Look for a second label on the battery.",
  trouble: "AERIS does not answer right now",
  troubleWhat: "Scan the label again in a minute.",
  other: "العربية",
  fields: {
    partNumber: "Model",
    chemistry: "Chemistry",
    ratedCapacityAh: "Rated capacity",
    ratedEnergyWh: "Rated energy",
    nominalVoltageV: "Nominal voltage",
    massKg: "Weight",
  },
};
const ar: typeof en = {
  title: "ما تقوله الشركة المصنّعة",
  whats: { BATTERY: "بطارية قابلة لإعادة الشحن", MOTOR: "محرّك", OTHER: "قطعة من طائرة مسيّرة" },
  says: "هذه هي بيانات الشركة المصنّعة",
  more: "أما ما تبقّى من سعة هذه البطارية بالذات، فلا يراه إلا من يسمح له مالكها.",
  morePart: "أما تاريخ هذه القطعة بالذات، فلا يراه إلا من يسمح له مالكها.",
  retired: "هذه البطارية لم تعد مستخدمة. لا تشحنها، وسلّمها إلى نقطة تجميع.",
  retiredPart: "هذه القطعة لم تعد مستخدمة. لا تركّبها في طائرة.",
  documents: {
    DECLARATION_OF_CONFORMITY: "إعلان المطابقة للاتحاد الأوروبي",
    DUE_DILIGENCE: "مصدر موادها الخام",
    WASTE_INFORMATION: "كيف تُعيدها أو تُعيد تدويرها",
  },
  signIn: "سجّل الدخول لترى المزيد",
  noAccess: (organisation) => `ليس لدى ${organisation} إذن لرؤية هذه القطعة. يستطيع مالكها أن يشاركها معكم.`,
  code: "رمز الشريك الخاص بكم",
  elsewhere: (there, here) => `هذه القطعة تخصّ ${there}، وأنت تعمل الآن لصالح ${here}.`,
  open: (there) => `افتحها لصالح ${there}`,
  unknown: "هذا الملصق غير مستخدم",
  unknownWhat: "ربما أُلغي أو لم يُطبع أصلاً. ابحث عن ملصق ثانٍ على البطارية.",
  trouble: "لا يستجيب AERIS في هذه اللحظة",
  troubleWhat: "امسح الملصق مرة أخرى بعد دقيقة.",
  other: "English",
  fields: {
    partNumber: "الطراز",
    chemistry: "نوع الخلايا",
    ratedCapacityAh: "السعة المقننة",
    ratedEnergyWh: "الطاقة المقننة",
    nominalVoltageV: "الجهد الاسمي",
    massKg: "الوزن",
  },
};
export const publicText = { en, ar };
export type Language = keyof typeof publicText;
/** The first language of the browser that we speak. English when it speaks none of ours. */
export const languageOf = (accepted: string | null): Language =>
  (accepted ?? "")
    .split(",")
    .map((one) => one.trim().slice(0, 2).toLowerCase())
    .find((one): one is Language => one in publicText) ?? "en";
