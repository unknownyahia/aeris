import type { Basis, BatteryPassport, BatteryUnit, ModelDocument, PartType } from "@/api/types";
import { text } from "@/text";
import { fileAddress } from "@/ui/file-address";
import { amount, exactPercent, longDay, longMonth, percent, withUnit } from "@/ui/format";
import { unit } from "./battery-facts";
import { said } from "./model-facts";

export type Fact = BatteryPassport["facts"][number];
export type State = "known" | "missing" | "free";
/** One thing that is known, in words, and how somebody came to know it. */
export type Known = {
  words: string;
  /** Opens the document that says it. */
  href?: string;
  /** A measurement says how and when, a word of the maker in which document it stands. */
  basis?: Basis;
  at?: string;
  source?: { name: string; url?: string };
};
const t = text.passport;

/** `free` is what the EU does not ask of batteries of this class, and nobody has entered it either. */
export const stateOf = (fact: Fact): State => (fact.known ? "known" : fact.needed ? "missing" : "free");

/** How many of the facts that are asked for are there. When nothing is asked for, all of them count. */
export function count({ facts, needed }: Pick<BatteryPassport, "facts" | "needed">) {
  const asked = needed ? facts.filter((f) => f.needed) : facts;
  return { known: asked.filter((f) => f.known).length, of: asked.length };
}

/** The four parts of the page, each with who may read it. */
export function groups(facts: Fact[]) {
  const model = (access: Fact["access"]) =>
    facts.filter((f) => f.about === "MODEL" && f.access === access && stateOf(f) !== "free");
  return (
    [
      ["battery", facts.filter((f) => f.about === "BATTERY" && stateOf(f) !== "free")],
      ["everybody", model("PUBLIC")],
      ["repairers", model("LEGITIMATE_INTEREST")],
      ["authorities", model("AUTHORITY")],
    ] as [keyof typeof t.groups, Fact[]][]
  ).filter(([, some]) => some.length > 0);
}

/** Where a fact about the model stands: in these values, and in documents of this kind. */
const values: Record<string, string[]> = {
  manufacturer: ["publicFields.manufacturer"],
  weight: ["massKg"],
  capacity: ["ratedCapacityAh", "ratedEnergyWh"],
  chemistry: ["chemistry"],
  hazardousSubstances: ["publicFields.hazardousSubstances"],
  extinguishingAgent: ["publicFields.extinguishingAgent"],
  criticalRawMaterials: ["publicFields.criticalRawMaterials"],
  materialComposition: ["publicFields.materialComposition"],
  carbonFootprint: ["publicFields.carbonFootprint"],
  recycledContent: ["publicFields.recycledContent"],
  renewableContent: ["publicFields.renewableContentPercent"],
  ratedCapacity: ["ratedCapacityAh"],
  voltages: ["minimumVoltageV", "nominalVoltageV", "maximumVoltageV"],
  originalPower: ["publicFields.originalPower"],
  expectedLife: ["expectedCycles", "publicFields.cycleLifeReferenceTest"],
  exhaustionThreshold: ["publicFields.exhaustionThresholdPercent"],
  storageTemperature: ["publicFields.storageTemperature"],
  warranty: ["publicFields.warranty"],
  roundTripEfficiency: ["publicFields.roundTripEfficiency"],
  internalResistance: ["publicFields.internalResistance"],
  cycleLifeCRate: ["publicFields.cycleLifeCRate"],
  markings: ["publicFields.markings"],
  wasteInformation: ["publicFields.wasteUrl"],
  detailedComposition: ["restrictedFields.detailedComposition"],
  spareParts: ["restrictedFields.spareParts"],
  dismantling: ["restrictedFields.dismantling"],
  safetyMeasures: ["restrictedFields.safetyMeasures"],
};
const papers: Record<string, ModelDocument["kind"]> = {
  dueDiligence: "DUE_DILIGENCE",
  declarationOfConformity: "DECLARATION_OF_CONFORMITY",
  wasteInformation: "WASTE_INFORMATION",
  spareParts: "SPARE_PARTS",
  dismantling: "DISMANTLING",
  safetyMeasures: "SAFETY",
  testReports: "TEST_REPORT",
};

function aboutModel(key: string, type: PartType, documents: ModelDocument[]): Known[] {
  if (key === "modelIdentifier") return type.makerPartNumber ? [{ words: type.makerPartNumber }] : [];
  const model = type.battery;
  if (!model) return [];
  if (key === "category")
    return model.euBatteryClass === "UNKNOWN" ? [] : [{ words: text.model.classes[model.euBatteryClass] }];
  const fields = values[key] ?? [];
  const words = fields.map((f) => said(model, f));
  const source = model.sources.find((s) => s.field === fields.find((_, i) => words[i]));
  const lines: Known[] = [];
  if (words.some(Boolean))
    lines.push({
      words: key === "voltages" ? t.voltages(words) : text.listed(...words),
      ...(source && { source: { name: source.document, url: source.url } }),
    });
  for (const { file, kind } of documents)
    if (kind === papers[key] && file.state !== "BLOCKED")
      lines.push({ words: file.name, href: fileAddress(file.id) });
  return lines;
}

const wordsOf: Record<string, (word: string) => string> = {
  monthOfManufacture: longMonth,
  firstUse: (day) => longDay(`${day}T12:00:00Z`),
  status: (word) => text.numbers.eu[word as NonNullable<BatteryUnit["euStatus"]>],
};
function aboutBattery({ key, values }: Fact): Known[] {
  return values.map(({ text: word, number = 0, unit: name, property, basis, at }) => {
    if (word) return { words: wordsOf[key]?.(word) ?? word };
    const read =
      name === "%" ? exactPercent(number) : name ? withUnit(amount(number), unit(name)) : amount(number);
    const words =
      key === "inspections"
        ? t.inspections(number)
        : key === "remainingCapacity"
          ? t.left(percent(number))
          : key === "cycles" || !property
            ? read
            : `${text.properties[property]}: ${read}`;
    return { words, basis, at };
  });
}

/** What is known about one fact, one line for each value. Nothing when nobody knows it. */
export const known = (fact: Fact, type: PartType, documents: ModelDocument[]) =>
  fact.about === "MODEL" ? aboutModel(fact.key, type, documents) : aboutBattery(fact);

/** "TechnicalPropertyAreas.Lifetime.ExpectedNumberOfCycles" is "Expected number of cycles". */
export function lineOfForm(path: string) {
  const last = path.split(".").at(-1)!;
  const words = last.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
}
