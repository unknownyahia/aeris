import type { Evidence, EvidenceInput, Permission } from "@/api/types";
import { text } from "@/text";
import type { Who } from "@/ui";
import { fromDayAndTime } from "@/ui/format";
import { valueOf } from "./battery-facts";
import { number, type ProtocolBody, type Typed } from "./test-check";

// What a form for a correction needs to know. The API checks everything again.

/** The value that a test is about. */
export const mainProperty: Partial<Record<Evidence["kind"], string>> = {
  CAPACITY_TEST: "DISCHARGE_CAPACITY",
  RESISTANCE_TEST: "PACK_RESISTANCE",
};

/** A test that still stands, and what stood there before somebody put it right, the newest first. */
export type Chain = { test: Evidence; before: Evidence[] };
export function chains(tests: Evidence[]): Chain[] {
  const known = new Map(tests.map((t) => [t.id, t]));
  return tests
    .filter((t) => !t.correctedBy || !known.has(t.correctedBy))
    .map((test) => {
      const before: Evidence[] = [];
      for (let wrong = known.get(test.corrects ?? ""); wrong; wrong = known.get(wrong.corrects ?? ""))
        before.push(wrong);
      return { test, before };
    });
}

const day = 24 * 3_600_000;
/** People put their own slips right for one day. Some roles put everything right that the organisation wrote. */
export function mayCorrect(
  test: Evidence,
  who: Pick<Who, "organisationId" | "personId">,
  may: Permission[],
  now: string,
) {
  if (test.organisation.id !== who.organisationId || test.withdrawn || test.correctedBy) return false;
  if (test.source.kind === "SIMULATOR" || !may.includes("EVIDENCE_ADD")) return false;
  const own = test.person?.id === who.personId && Date.parse(now) - Date.parse(test.recordedAt) < day;
  return own || may.includes("EVIDENCE_CORRECT");
}

const round = (value: number) => String(Number(value.toPrecision(12)));
/** The values of a stored test, the way somebody typed them. Cycles stand there as the display showed them. */
export function typedFrom(test: Evidence): Typed {
  const typed: Typed = {};
  for (const v of test.values) if (v.property !== "CYCLE_COUNTER") typed[v.property] = round(v.value);
  const counter = valueOf(test, "CYCLE_COUNTER");
  if (counter) typed.CYCLE_COUNT = round(counter.value);
  const main = mainProperty[test.kind];
  const exact = main ? valueOf(test, main)?.uncertainty : undefined;
  if (exact != null) typed.UNCERTAINTY = round(exact);
  return typed;
}

/** What the form asks for: the values of the test, and what its protocol wants to know. The main one comes first. */
export function fieldsOf(test: Evidence, protocol: ProtocolBody | null) {
  const main = mainProperty[test.kind];
  const wanted = new Set([
    ...(main ? [main, "UNCERTAINTY"] : []),
    ...test.values.map((v) => v.property),
    ...(test.kind === "CAPACITY_TEST" && protocol ? [...protocol.requires, ...(protocol.asksFor ?? [])] : []),
  ]);
  wanted.delete("CYCLE_COUNTER");
  const order = Object.keys(text.test.values);
  const place = (f: string) => (f === main ? -1 : order.includes(f) ? order.indexOf(f) : order.length);
  return [...wanted].sort((a, b) => place(a) - place(b));
}

const units: Record<string, string> = { "°C": "degC", mΩ: "mOhm", "": "cycles" };
const unitOf = (field: string, test: Evidence) =>
  valueOf(test, field)?.unit ??
  units[text.test.values[field]?.[1] ?? ""] ??
  text.test.values[field]?.[1] ??
  "";

/** The complete right test, as the API wants it. */
export function rightTest(
  test: Evidence,
  typed: Typed,
  { when, sourceId, note }: { when: string; sourceId: string; note?: string },
): EvidenceInput {
  const main = mainProperty[test.kind];
  // Photos and reports stay with the test. One that the virus check stopped is gone.
  const kept = test.files.filter((f) => f.state !== "BLOCKED");
  return {
    kind: test.kind,
    place: test.place,
    observedAt: when ? fromDayAndTime(when) : test.observedAt,
    sourceId,
    ...(test.protocol ? { protocol: test.protocol } : {}),
    values: Object.keys(typed)
      .filter((f) => f !== "UNCERTAINTY" && number(typed[f]) != null)
      .map((f) => {
        const exact = f === main ? number(typed.UNCERTAINTY) : (valueOf(test, f)?.uncertainty ?? null);
        return {
          property: f,
          value: number(typed[f])!,
          unit: unitOf(f, test),
          ...(exact != null ? { uncertainty: exact } : {}),
        };
      }),
    ...(kept.length ? { fileIds: kept.map((f) => f.id) } : {}),
    ...((note ?? test.note) ? { note: note ?? test.note! } : {}),
  };
}

export type Slip = keyof typeof text.correct.slips;
/** The most likely reason, from what has changed. Nobody has to type it. */
export function guessSlip(before: Typed, after: Typed, moved: { day: boolean; device: boolean }): Slip | "" {
  const changed = Object.keys({ ...before, ...after }).filter(
    (f) => number(before[f]) !== number(after[f]) && f !== "UNCERTAINTY",
  );
  if (!changed.length) return moved.device ? "device" : moved.day ? "day" : "";
  const [was, is] = [number(before[changed[0]]), number(after[changed[0]])];
  if (changed.length > 1 || !was || !is) return "typing";
  const times = Math.max(was / is, is / was);
  const near = (factor: number) => Math.abs(times / factor - 1) < 0.001;
  return near(1000) ? "unit" : near(10) || near(100) ? "point" : "typing";
}
/** "The decimal point was wrong. Seen on the photo" */
export const reasonOf = (first: string, more: string) =>
  [first, more.trim()].filter(Boolean).join(". ").trim();

/** The first words of a remark about a test that somebody else wrote. */
export const aboutTest = (day: string, by: string, value: string | null) =>
  text.remark.about(day, by, value ?? "");
