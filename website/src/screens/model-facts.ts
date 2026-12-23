import type { BatteryFacts, BatteryModel, NewPartType, PartType } from "@/api/types";
import { text } from "@/text";
import { amount, exactPercent, latinDigits, withUnit } from "@/ui/format";
import { unit } from "./battery-facts";

// The values of a battery model, how they look as words, and the slips that people make when they copy a data sheet.
// Everything here is a plain rule with tests. The backend checks all of it again.

type Kind = "number" | "whole" | "text" | "long" | "url" | "email";
type One = { kind: Kind; unit?: string; need?: boolean };
/** One value, some values that belong together, a list of such groups, a list of words, or signs to choose. */
export type Shape =
  | { is: "one"; one: One }
  | { is: "group"; parts: Record<string, One> }
  | { is: "list"; parts: Record<string, One> }
  | { is: "words" }
  | { is: "choices"; of: string[] };

const one = (kind: Kind, unit?: string, need?: boolean): Shape => ({ is: "one", one: { kind, unit, need } });
const substance = {
  name: { kind: "text", need: true },
  casNumber: { kind: "text" },
  sharePercent: { kind: "number", unit: "%" },
} as const;

/** The numbers that a maker prints, the most important one first. */
export const numbers: Record<string, Shape> = {
  ratedCapacityAh: one("number", "Ah", true),
  nominalVoltageV: one("number", "V", true),
  ratedEnergyWh: one("number", "Wh"),
  massKg: one("number", "kg"),
  cellsInSeries: one("whole", undefined),
  minimumVoltageV: one("number", "V"),
  maximumVoltageV: one("number", "V"),
  maximumDischargeA: one("number", "A"),
  expectedCycles: one("whole", "cycles"),
  chemistry: {
    is: "choices",
    of: ["LIPO", "LIHV", "LI_ION_NMC", "LI_ION_NCA", "LFP", "SEMI_SOLID", "OTHER"],
  },
};
/** What only the EU passport asks for. */
export const passportShapes: Record<string, Shape> = {
  "publicFields.manufacturer": {
    is: "group",
    parts: {
      name: { kind: "text", need: true },
      address: { kind: "text", need: true },
      url: { kind: "url" },
      email: { kind: "email" },
    },
  },
  "publicFields.warranty": one("text"),
  "publicFields.storageTemperature": {
    is: "group",
    parts: {
      minimumC: { kind: "number", unit: "°C", need: true },
      maximumC: { kind: "number", unit: "°C", need: true },
      referenceTest: { kind: "text" },
    },
  },
  "publicFields.voltageTemperatureRange": {
    is: "group",
    parts: {
      minimumC: { kind: "number", unit: "°C", need: true },
      maximumC: { kind: "number", unit: "°C", need: true },
    },
  },
  "publicFields.originalPower": {
    is: "group",
    parts: {
      watts: { kind: "number", unit: "W", need: true },
      limits: { kind: "text" },
      temperatureRange: { kind: "text" },
    },
  },
  "publicFields.internalResistance": {
    is: "group",
    parts: { packMilliohm: { kind: "number", unit: "mΩ" }, cellMilliohm: { kind: "number", unit: "mΩ" } },
  },
  "publicFields.roundTripEfficiency": {
    is: "group",
    parts: {
      initialPercent: { kind: "number", unit: "%", need: true },
      halfLifePercent: { kind: "number", unit: "%" },
    },
  },
  "publicFields.cycleLifeReferenceTest": one("text"),
  "publicFields.cycleLifeCRate": one("text"),
  "publicFields.exhaustionThresholdPercent": one("number", "%"),
  "publicFields.materialComposition": { is: "list", parts: substance },
  "publicFields.criticalRawMaterials": { is: "words" },
  "publicFields.hazardousSubstances": { is: "list", parts: substance },
  "publicFields.extinguishingAgent": one("text"),
  "publicFields.carbonFootprint": {
    is: "group",
    parts: {
      kgCo2ePerKwh: { kind: "number", unit: "kg CO₂ / kWh", need: true },
      performanceClass: { kind: "text" },
      studyUrl: { kind: "url" },
    },
  },
  "publicFields.recycledContent": {
    is: "group",
    parts: {
      cobaltPercent: { kind: "number", unit: "%" },
      lithiumPercent: { kind: "number", unit: "%" },
      nickelPercent: { kind: "number", unit: "%" },
      leadPercent: { kind: "number", unit: "%" },
    },
  },
  "publicFields.renewableContentPercent": one("number", "%"),
  "publicFields.markings": { is: "choices", of: ["SEPARATE_COLLECTION", "CADMIUM", "LEAD"] },
  "publicFields.wasteUrl": one("url"),
  "restrictedFields.detailedComposition": {
    is: "group",
    parts: { cathode: { kind: "text" }, anode: { kind: "text" }, electrolyte: { kind: "text" } },
  },
  "restrictedFields.dismantling": {
    is: "group",
    parts: {
      fasteners: { kind: "text" },
      tools: { kind: "text" },
      cellCount: { kind: "whole" },
      layout: { kind: "text" },
      warnings: { kind: "long" },
    },
  },
  "restrictedFields.spareParts": {
    is: "list",
    parts: {
      name: { kind: "text", need: true },
      number: { kind: "text" },
      supplier: { kind: "text" },
      contact: { kind: "text" },
    },
  },
  "restrictedFields.safetyMeasures": one("long"),
};
const shapes = { ...numbers, ...passportShapes };
const many = (field: string) => field === "publicFields.markings";

/**
 * A number as people type it: "41", "14.7", "14,7" and "2,132". A comma before exactly three digits separates thousands,
 * as in the data sheets of most makers.
 */
export function numberTyped(typed: string | undefined): number | null {
  let word = latinDigits(typed ?? "")
    .replace(/[\s\u00a0\u202f'’]/g, "")
    .replace("−", "-");
  if (/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(word)) word = word.replaceAll(",", "");
  else if (/^-?\d*,\d+$/.test(word)) word = word.replace(",", ".");
  const value = Number(word);
  return word === "" || Number.isNaN(value) ? null : value;
}

// ---- As words, for reading ------------------------------------------------------------------------------------------

/** A value inside a model, by its name in the API: "ratedCapacityAh" or "publicFields.warranty". */
export function valueIn(model: BatteryModel, field: string): unknown {
  return field
    .split(".")
    .reduce<unknown>((at, step) => (at as Record<string, unknown> | undefined)?.[step], model);
}
const plain = (value: unknown, one: One) =>
  typeof value !== "number"
    ? String(value)
    : one.unit === "%"
      ? exactPercent(value)
      : one.unit
        ? withUnit(amount(value), unit(one.unit))
        : amount(value);
/** Some values in one line. A bare number needs its name, and so do values that all have the same unit. */
function line(parts: Record<string, One>, group: Record<string, unknown>, names: Record<string, string>) {
  const list = Object.values(parts);
  const alike = list.length > 1 && list.every((p) => p.unit && p.unit === list[0].unit);
  return text.listed(
    ...Object.entries(parts)
      .filter(([key]) => group[key] != null)
      .map(([key, part]) => {
        const value = plain(group[key], part);
        return alike || (part.kind === "whole" && !part.unit) ? `${names[key]}: ${value}` : value;
      }),
  );
}

/** The value in one line, with its unit, or nothing when the maker does not say it. */
export function said(model: BatteryModel, field: string): string | null {
  const value = valueIn(model, field);
  const shape = shapes[field];
  if (value == null || !shape) return null;
  const t = text.model;
  if (field === "chemistry") return t.chemistry[value as keyof typeof t.chemistry];
  if (field.endsWith("emperature") || field.endsWith("TemperatureRange")) {
    const { minimumC, maximumC, referenceTest } = value as Record<string, never>;
    return text.listed(t.range(minimumC, maximumC), referenceTest);
  }
  switch (shape.is) {
    case "one":
      return plain(value, shape.one);
    case "words":
      return text.listed(...(value as string[]));
    case "choices":
      return text.listed(...(value as string[]).map((v) => t.markings[v] ?? v));
    case "group":
      return line(shape.parts, value as Record<string, unknown>, t.inputs[field]?.parts ?? {});
    case "list":
      return (value as Record<string, unknown>[]).map((row) => line(shape.parts, row, {})).join("; ");
  }
}
/** The fields that this model fills, in the order of the list. */
export const filledIn = (model: BatteryModel, under: "publicFields." | "restrictedFields." | "") =>
  Object.keys(under ? passportShapes : numbers).filter(
    (f) => f.startsWith(under) && valueIn(model, f) != null,
  );

// ---- The form ---------------------------------------------------------------------------------------------------------

export type Row = Record<string, string>;
/** What somebody typed for one value: the value, the words of the maker, and the document they stand in. */
export type Entry = { rows: Row[]; words: string; doc: number; page: string };
export type Doc = { id: number; name: string; url: string; readOn: string };
export type TypedModel = {
  maker: string;
  code: string;
  makerPartNumber: string;
  euBatteryClass: BatteryFacts["euBatteryClass"];
  docs: Doc[];
  entries: Record<string, Entry>;
};
export const blank = (doc: number): Entry => ({ rows: [{}], words: "", doc, page: "" });
export const isFilled = (entry: Entry | undefined) =>
  !!entry?.rows.some((row) => Object.values(row).some((v) => v.trim()));

const asTyped = (value: unknown) => (value == null ? "" : String(value));
function rowsOf(field: string, value: unknown): Row[] {
  const shape = shapes[field];
  if (shape.is === "list" || shape.is === "group")
    return (Array.isArray(value) ? value : [value]).map((row: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(row).map(([key, v]) => [key, asTyped(v)])),
    );
  if (shape.is === "words") return [{ value: (value as string[]).join(", ") }];
  if (Array.isArray(value)) return value.map((v) => ({ value: asTyped(v) }));
  return [{ value: asTyped(value) }];
}
const paged = /^(.*?),? (?:page|p\.) ?([\w–-]+)$/i;

/** An existing model as the form shows it. A document that several values share stands there once. */
export function typedFrom(type: PartType | null, today: string): TypedModel {
  const model = type?.battery;
  const docs: Doc[] = [];
  const entries: TypedModel["entries"] = {};
  for (const source of model?.sources ?? []) {
    const [, name = source.document, page = ""] = source.document.match(paged) ?? [];
    const { url = "" } = source;
    let doc = docs.find((d) => d.name === name && d.url === url && d.readOn === source.readOn);
    if (!doc) docs.push((doc = { id: docs.length + 1, name, url, readOn: source.readOn }));
    const value = valueIn(model!, source.field);
    if (value != null && shapes[source.field])
      entries[source.field] = {
        rows: rowsOf(source.field, value),
        words: source.statedAs,
        doc: doc.id,
        page,
      };
  }
  if (!docs.length) docs.push({ id: 1, name: "", url: "", readOn: today });
  return {
    maker: type?.maker ?? "",
    code: type?.code ?? "",
    makerPartNumber: type?.makerPartNumber ?? "",
    euBatteryClass: model?.euBatteryClass ?? "UNKNOWN",
    docs,
    entries,
  };
}

const typedValue = (typed: string | undefined, kind: Kind) =>
  kind === "number" || kind === "whole" ? numberTyped(typed) : typed?.trim() || null;
function valueOf(field: string, entry: Entry): unknown {
  const shape = shapes[field];
  const group = (parts: Record<string, One>, row: Row) =>
    Object.fromEntries(
      Object.entries(parts)
        .map(([key, { kind }]) => [key, typedValue(row[key], kind)])
        .filter(([, value]) => value != null),
    );
  switch (shape.is) {
    case "one":
      return typedValue(entry.rows[0]?.value, shape.one.kind);
    case "group":
      return group(shape.parts, entry.rows[0]);
    case "list":
      return entry.rows.map((row) => group(shape.parts, row)).filter((row) => Object.keys(row).length);
    case "words":
      return (entry.rows[0]?.value ?? "")
        .split(/[,;،؛\n]/)
        .map((w) => w.trim())
        .filter(Boolean);
    case "choices":
      return many(field) ? entry.rows.map((row) => row.value).filter(Boolean) : entry.rows[0]?.value || null;
  }
}
const order = Object.keys(shapes);
const filledFields = (typed: TypedModel) => order.filter((field) => isFilled(typed.entries[field]));

/** What the form sends. Call it only when `slips` found nothing. */
export function modelFrom(typed: TypedModel): NewPartType {
  const battery: Record<string, unknown> = { euBatteryClass: typed.euBatteryClass };
  const sources = filledFields(typed).map((field) => {
    const entry = typed.entries[field];
    const [group, name] = field.split(".");
    if (name) battery[group] = { ...(battery[group] as object), [name]: valueOf(field, entry) };
    else battery[group] = valueOf(field, entry);
    const doc = typed.docs.find((d) => d.id === entry.doc)!;
    return {
      field,
      document: [doc.name.trim(), entry.page.trim() && `page ${entry.page.trim()}`]
        .filter(Boolean)
        .join(", "),
      statedAs: entry.words.trim(),
      ...(doc.url.trim() ? { url: doc.url.trim() } : {}),
      readOn: doc.readOn,
    };
  });
  const maker = typed.maker.trim();
  const code = typed.code.trim();
  return {
    code,
    name: `${maker} ${code}`,
    category: "BATTERY",
    maker,
    ...(typed.makerPartNumber.trim() ? { makerPartNumber: typed.makerPartNumber.trim() } : {}),
    battery: { ...battery, sources } as unknown as BatteryFacts,
  };
}

export type Slip = { field: string; says: string; use?: { field: string; value: string } };
const wholeAddress = /^https?:\/\/[^\s/"<>]+[^\s"<>]*$/;

/** What still stands in the way, in the order of the page. The backend knows the same rules and some more. */
export function slips(typed: TypedModel, today: string): Slip[] {
  const t = text.model.slips;
  const found: Slip[] = [];
  const say = (field: string, says: string, use?: Slip["use"]) => found.push({ field, says, use });
  if (!typed.maker.trim()) say("maker", t.maker);
  if (!typed.code.trim()) say("code", t.code);
  const fields = filledFields(typed);
  const used = new Set(fields.map((f) => typed.entries[f].doc));
  typed.docs.forEach((doc, i) => {
    if (!used.has(doc.id) && (typed.docs.length > 1 || fields.length === 0)) return;
    if (!doc.name.trim()) say(`docs.${i}.name`, t.docName);
    if (doc.url.trim() && !wholeAddress.test(doc.url.trim())) say(`docs.${i}.url`, t.docUrl);
    if (!doc.readOn) say(`docs.${i}.readOn`, t.docDay);
    else if (doc.readOn > today) say(`docs.${i}.readOn`, t.future);
  });
  for (const [field, shape] of Object.entries(numbers))
    if (shape.is === "one" && shape.one.need && !isFilled(typed.entries[field])) say(field, t.needed);
  for (const field of fields) {
    const entry = typed.entries[field];
    const wrong = misfit(shapes[field], entry);
    if (wrong) say(field, wrong);
    else if (!entry.words.trim()) say(field, t.words);
  }
  found.push(...misfits(typed));
  return found;
}
/** A value that is no number, or a part that is missing. */
function misfit(shape: Shape, entry: Entry): string | null {
  const t = text.model.slips;
  const wrong = (part: One, typed: string | undefined) => {
    if (!typed?.trim()) return part.need ? t.partMissing : null;
    if (part.kind === "url") return wholeAddress.test(typed.trim()) ? null : t.docUrl;
    if (part.kind !== "number" && part.kind !== "whole") return null;
    const value = numberTyped(typed);
    if (value == null || (part.unit !== "°C" && value < 0)) return t.number;
    return part.kind === "whole" && !Number.isInteger(value) ? t.whole : null;
  };
  if (shape.is === "one") return wrong({ ...shape.one, need: true }, entry.rows[0].value);
  if (shape.is !== "group" && shape.is !== "list") return null;
  for (const row of entry.rows) {
    if (!isFilled({ ...entry, rows: [row] })) continue;
    for (const [key, part] of Object.entries(shape.parts)) {
      const says = wrong(part, row[key]);
      if (says) return says;
    }
  }
  return null;
}
/** Two values that cannot both be right: nearly always another unit. */
function misfits(typed: TypedModel): Slip[] {
  const t = text.model.slips;
  const read = (field: string) => numberTyped(typed.entries[field]?.rows[0]?.value);
  const [ah, volts, wh, kg, cells] = [
    "ratedCapacityAh",
    "nominalVoltageV",
    "ratedEnergyWh",
    "massKg",
    "cellsInSeries",
  ].map(read);
  if (!ah || !volts) return [];
  const found: Slip[] = [];
  const product = ah * volts;
  const near = (value: number, target: number) => value >= target * 0.9 && value <= target * 1.1;
  const perKg = kg ? (wh || product) / kg : null;
  const real = (value: number | null) => value != null && value >= 20 && value <= 600;
  const milli =
    ah >= 1000 &&
    (wh ? near(wh, product / 1000) : product > 50_000 || (!real(perKg) && real(perKg && perKg / 1000)));
  if (milli)
    found.push({
      field: "ratedCapacityAh",
      says: t.milli(amount(ah), amount(ah / 1000)),
      use: { field: "ratedCapacityAh", value: String(ah / 1000) },
    });
  else if (wh && near(wh, product / 1000))
    found.push({
      field: "ratedEnergyWh",
      says: t.kilo(amount(wh), amount(wh * 1000)),
      use: { field: "ratedEnergyWh", value: String(wh * 1000) },
    });
  else if (wh && !near(wh, product))
    found.push({
      field: "ratedEnergyWh",
      says: t.energy(amount(volts), amount(ah), amount(Math.round(product)), amount(wh)),
    });
  else if (kg && !real(perKg))
    found.push(
      real(perKg! * 1000)
        ? {
            field: "massKg",
            says: t.grams(amount(kg), amount(kg / 1000)),
            use: { field: "massKg", value: String(kg / 1000) },
          }
        : { field: "massKg", says: t.weight(amount(Math.round(perKg!))) },
    );
  const lowest = read("minimumVoltageV");
  const highest = read("maximumVoltageV");
  if (lowest && lowest >= volts) found.push({ field: "minimumVoltageV", says: t.lowest(amount(volts)) });
  if (highest && highest <= volts) found.push({ field: "maximumVoltageV", says: t.highest(amount(volts)) });
  if (cells && (volts / cells < 2 || volts / cells > 4.2))
    found.push({ field: "cellsInSeries", says: t.cells(cells, amount(volts / cells, 1)) });
  return found;
}
/** "52 V times 41 Ah is 2,132 Wh": lets people check the unit in their head, also when the maker gives no energy. */
export function sum(typed: TypedModel): string | null {
  const [ah, volts, wh] = ["ratedCapacityAh", "nominalVoltageV", "ratedEnergyWh"].map((f) =>
    numberTyped(typed.entries[f]?.rows[0]?.value),
  );
  if (!ah || !volts) return null;
  const product = amount(Math.round(ah * volts));
  return wh
    ? text.model.sumFits(amount(volts), amount(ah), product, amount(wh))
    : text.model.sum(amount(volts), amount(ah), product);
}

/** Which place of the form the backend means: "battery.sources.2.url" is the document of the third value. */
export function placeOf(field: string | undefined, typed: TypedModel): string | undefined {
  if (!field) return undefined;
  const name = field.replace(/^battery\./, "");
  const source = name.match(/^sources(?:\.|\[)(\d+)\]?\.(\w+)/);
  if (!source)
    return order.find((f) => name === f || name.startsWith(`${f}.`) || name.startsWith(`${f}[`)) ?? name;
  const value = filledFields(typed)[Number(source[1])];
  const doc = typed.docs.findIndex((d) => d.id === typed.entries[value]?.doc);
  return source[2] === "url" || source[2] === "readOn" || source[2] === "document"
    ? `docs.${doc}.${source[2] === "document" ? "name" : source[2]}`
    : value;
}
