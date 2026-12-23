import type { euFields, euInputs, markings } from "./eu-fields";

/** The fields of the EU battery passport for people who read Arabic. */
export const arabicFields: typeof euFields = {
  manufacturer: "عنوان الشركة المصنّعة",
  category: "فئة البطارية",
  modelIdentifier: "رقم الطراز لدى الشركة المصنّعة",
  weight: "الوزن",
  capacity: "السعة والطاقة",
  chemistry: "نوع الخلايا",
  hazardousSubstances: "المواد الخطرة",
  extinguishingAgent: "ما يطفئ الحريق",
  criticalRawMaterials: "المواد الخام الحرجة",
  materialComposition: "مما تتكوّن",
  carbonFootprint: "البصمة الكربونية",
  dueDiligence: "تقرير عن مصادر المواد الخام",
  recycledContent: "المحتوى المعاد تدويره",
  renewableContent: "المحتوى المتجدد",
  ratedCapacity: "السعة الاسمية",
  voltages: "أدنى جهد والجهد الاسمي وأعلى جهد",
  originalPower: "القدرة وهي جديدة",
  expectedLife: "العمر المتوقع والاختبار الذي يستند إليه",
  exhaustionThreshold: "السعة عند نهاية عمرها",
  storageTemperature: "حرارة التخزين",
  warranty: "الضمان",
  roundTripEfficiency: "كفاءة الطاقة",
  internalResistance: "المقاومة الداخلية",
  cycleLifeCRate: "التيار في اختبار العمر",
  markings: "الرموز على البطارية",
  declarationOfConformity: "إعلان المطابقة للاتحاد الأوروبي",
  wasteInformation: "ماذا تفعل بالقديمة",
  detailedComposition: "المهبط والمصعد والإلكتروليت",
  spareParts: "قطع الغيار",
  dismantling: "كيف تُفتح",
  safetyMeasures: "خطوات السلامة",
  testReports: "تقارير اختبار الشركة المصنّعة",
};
const f = arabicFields;
export const arabicInputs: typeof euInputs = {
  "publicFields.manufacturer": {
    name: f.manufacturer,
    parts: { name: "الشركة", address: "العنوان البريدي", url: "عنوان الويب", email: "البريد الإلكتروني" },
  },
  "publicFields.warranty": { name: f.warranty, hint: "كم مدته، وبأي شروط." },
  "publicFields.storageTemperature": {
    name: f.storageTemperature,
    parts: { minimumC: "من", maximumC: "إلى", referenceTest: "الاختبار الذي يستند إليه" },
  },
  "publicFields.voltageTemperatureRange": {
    name: "الحرارة التي تصحّ فيها قيم الجهد",
    parts: { minimumC: "من", maximumC: "إلى" },
  },
  "publicFields.originalPower": {
    name: f.originalPower,
    parts: { watts: "القدرة", limits: "الحدود", temperatureRange: "عند أي حرارة" },
  },
  "publicFields.internalResistance": {
    name: f.internalResistance,
    parts: { packMilliohm: "البطارية كلها", cellMilliohm: "خلية واحدة" },
  },
  "publicFields.roundTripEfficiency": {
    name: f.roundTripEfficiency,
    hint: "كم يعود من الطاقة التي شُحنت بها.",
    parts: { initialPercent: "وهي جديدة", halfLifePercent: "عند منتصف عمرها" },
  },
  "publicFields.cycleLifeReferenceTest": {
    name: "الاختبار الذي يستند إليه العمر المتوقع",
    hint: "اسم المعيار أو الطريقة.",
  },
  "publicFields.cycleLifeCRate": {
    name: f.cycleLifeCRate,
    hint: "مثلاً 0.5C للشحن و1C للتفريغ.",
  },
  "publicFields.exhaustionThresholdPercent": { name: f.exhaustionThreshold },
  "publicFields.materialComposition": {
    name: f.materialComposition,
    parts: { name: "المادة", casNumber: "رقم CAS", sharePercent: "نسبتها من الوزن" },
  },
  "publicFields.criticalRawMaterials": {
    name: f.criticalRawMaterials,
    hint: "كل مادة فوق 0.1% من الوزن، وبينها فواصل.",
  },
  "publicFields.hazardousSubstances": {
    name: f.hazardousSubstances,
    hint: "كلها ما عدا الزئبق والكادميوم والرصاص.",
    parts: { name: "المادة", casNumber: "رقم CAS", sharePercent: "نسبتها من الوزن" },
  },
  "publicFields.extinguishingAgent": {
    name: f.extinguishingAgent,
    hint: "تمامًا كما تقوله الشركة المصنّعة.",
  },
  "publicFields.carbonFootprint": {
    name: f.carbonFootprint,
    parts: { kgCo2ePerKwh: "البصمة", performanceClass: "الفئة", studyUrl: "عنوان الدراسة على الويب" },
  },
  "publicFields.recycledContent": {
    name: f.recycledContent,
    parts: {
      cobaltPercent: "كوبالت",
      lithiumPercent: "ليثيوم",
      nickelPercent: "نيكل",
      leadPercent: "رصاص",
    },
  },
  "publicFields.renewableContentPercent": { name: f.renewableContent },
  "publicFields.markings": { name: f.markings },
  "publicFields.wasteUrl": {
    name: f.wasteInformation,
    hint: "صفحة الشركة المصنّعة عن الإرجاع وإعادة التدوير.",
  },
  "restrictedFields.detailedComposition": {
    name: f.detailedComposition,
    parts: { cathode: "المهبط", anode: "المصعد", electrolyte: "الإلكتروليت" },
  },
  "restrictedFields.dismantling": {
    name: f.dismantling,
    parts: {
      fasteners: "البراغي والمشابك",
      tools: "الأدوات",
      cellCount: "عدد الخلايا",
      layout: "كيف هي مرتّبة",
      warnings: "تحذيرات",
    },
  },
  "restrictedFields.spareParts": {
    name: f.spareParts,
    parts: { name: "القطعة", number: "الرقم", supplier: "المورّد", contact: "كيف يمكن الوصول إليه" },
  },
  "restrictedFields.safetyMeasures": { name: f.safetyMeasures },
};
export const arabicMarkings: typeof markings = {
  SEPARATE_COLLECTION: "سلة مهملات مشطوبة",
  CADMIUM: "Cd، للكادميوم",
  LEAD: "Pb، للرصاص",
};
