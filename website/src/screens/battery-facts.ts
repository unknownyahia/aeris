import type { Assessment, BatteryModel, Evidence, Integrity, Part, PartSummary } from "@/api/types";
import { text } from "@/text";
import { amount, longDay, measured, tolerance, withUnit } from "@/ui/format";
import { percentOf } from "@/ui/health";

// Small, tested rules that several screens share. Everything here only arranges what the API delivered.

export const valueOf = (test: Evidence | undefined, property: string) =>
  test?.values.find((v) => v.property === property);

/** Tests that still count, newest first. */
export const valid = (tests: Evidence[]) =>
  tests
    .filter((t) => !t.correctedBy && !t.withdrawn)
    .sort((a, b) => b.observedAt.localeCompare(a.observedAt));

/** Valid results as points of the health line. */
export const healthPoints = (results: Assessment[]) =>
  results.flatMap(({ health, replacedBy, withdrawn }) => {
    const percent = percentOf(health);
    return percent == null || replacedBy || withdrawn || !health.measuredAt
      ? []
      : [{ on: health.measuredAt, percent, uncertainty: health.uncertaintyPercent ?? 0 }];
  });

const symbols: Record<string, string> = { mOhm: "mΩ", degC: "°C" };
export const unit = (name: string) => (name === "cycles" ? text.cycles : (symbols[name] ?? name));
/** The value a test is about: "34.0 Ah" and "± 0.4". */
export function mainValue(test: Evidence) {
  const property = { CAPACITY_TEST: "DISCHARGE_CAPACITY", RESISTANCE_TEST: "PACK_RESISTANCE" }[
    test.kind as string
  ];
  const value = property ? valueOf(test, property) : undefined;
  if (!value) return null;
  const read = measured(value.value, value.uncertainty);
  // Every digit that somebody typed stays: whoever looks for a slip has to see that it says 3.69 and not 36.9.
  const typed = amount(value.value);
  const shown = typed.length > read.value.length ? typed : read.value;
  return { value: withUnit(shown, unit(value.unit)), exact: read.exact ? tolerance(read.exact) : "" };
}
/** What the check of the history found, in one or two sentences. */
export const brokenHistory = ({ problems: [first] }: Integrity) =>
  [first && text.historyProblems[first.problem]?.(first.position), text.battery.brokenWhat]
    .filter(Boolean)
    .join(" ");
/** The row of a file that a test came from, with a few rows above it. */
export const rowAddress = ({ importId, row }: NonNullable<Evidence["fromFile"]>) =>
  `/parts/import/${importId}?row=${row}#row-${row}`;
/** Who tested: the own person and device, or only the name of another organisation. "By hand" is no device. */
export function testedBy(test: Evidence, organisationId: string, inSentence?: "in a sentence") {
  if (test.organisation.id !== organisationId) return test.organisation.name;
  const person = test.person?.name;
  if (test.source.kind === "PERSON" && person) return person;
  return inSentence && person
    ? text.personOn(person, test.source.name)
    : text.listed(person, test.source.name);
}

export function whereText(where: Part["where"] | PartSummary["where"]) {
  if (where.state === "INSTALLED" && where.drone) return text.decide.inDrone(where.drone.code);
  if (where.state === "WITH_OTHER_ORGANISATION" && where.holder)
    return text.battery.withOther(where.holder.name);
  return where.state === "RETIRED" ? text.battery.retired : text.parts.shelf;
}

/** "Since 3 December", or "21 May to 3 December". */
export const staySpan = (from: string, until: string | null, now: string) =>
  until
    ? text.battery.from(longDay(from, now), longDay(until, now))
    : text.battery.sinceBig(longDay(from, now));

/** The day of the next test, or null when it is already due. */
export const nextTest = (due: string | null, now: string) => (due && due > now.slice(0, 10) ? due : null);

export const chemistry: Record<NonNullable<BatteryModel["chemistry"]>, string> = {
  LIPO: "LiPo",
  LIHV: "LiHV",
  LI_ION_NMC: "Li-ion NMC",
  LI_ION_NCA: "Li-ion NCA",
  LFP: "LFP",
  SEMI_SOLID: "Semi-solid",
  OTHER: "Lithium",
};
