import { text } from "@/text";
import { amount, latinDigits } from "@/ui/format";
import { stateOf, type State } from "@/ui/health";

/** The parts of a protocol that the form needs. See docs/battery-test-protocol.md. */
export type ProtocolBody = {
  requires: string[];
  asksFor?: string[];
  requiresUncertainty?: string[];
  startTemperatureC?: { minimum: number; maximum: number };
  /** The current as a share of the rated capacity: 0.2 means 8.2 A for 41 Ah. How far it may be off is a share of that. */
  dischargeRate?: number;
  dischargeRateTolerance?: number;
};
export type Typed = Record<string, string>;
export const number = (typed: string | undefined) => {
  const word = latinDigits(typed ?? "").trim();
  const value = Number(word.replace(",", "."));
  return word === "" || Number.isNaN(value) ? null : value;
};
/**
 * What was measured is true, also when the protocol wants something else. So the form says what AERIS will make of it, and
 * nobody has to type another number to get on.
 */
function outside(typed: Typed, protocol: ProtocolBody, rated: number): string | null {
  const t = text.test;
  const { startTemperatureC, dischargeRate, dischargeRateTolerance: share = 0 } = protocol;
  const target = (dischargeRate ?? 0) * rated;
  const current = { minimum: target * (1 - share) - 1e-9, maximum: target * (1 + share) + 1e-9 };
  const wants = [
    { field: "TEMPERATURE_START", range: startTemperatureC, unit: "°C" },
    { field: "DISCHARGE_CURRENT", range: target ? current : undefined, unit: "A" },
  ];
  for (const { field, range, unit } of wants) {
    const value = number(typed[field]);
    if (!range || value == null || (value >= range.minimum && value <= range.maximum)) continue;
    // Rounded to the inside, so a number that somebody copies from here fits.
    const [from, to] = [Math.ceil(range.minimum * 100) / 100, Math.floor(range.maximum * 100) / 100];
    return t.says.outside(t.values[field][0], amount(from), amount(to), unit);
  }
  return null;
}
/** What the form says while someone types. The API checks everything again. */
export function checkTest(
  typed: Typed,
  protocol: ProtocolBody,
  rated: number,
  last: { capacityAh: number; uncertaintyAh: number } | null,
): { ok: boolean; tone: State; says: string; percent: number | null; field?: string } {
  const t = text.test.says;
  const no = (says: string, field: string, percent: number | null = null) => ({
    ok: false,
    tone: "weak" as const,
    says,
    percent,
    field,
  });
  const ah = number(typed.DISCHARGE_CAPACITY);
  if (ah == null || ah <= 0) return no(t.empty, "DISCHARGE_CAPACITY");
  const percent = (ah / rated) * 100;
  // Less than a fifth of a new battery is hardly what somebody meant.
  if (ah / 1000 >= rated * 0.2 && ah / 1000 <= rated * 1.2)
    return no(t.milli(amount(ah / 1000)), "DISCHARGE_CAPACITY");
  if (percent > 120) return no(t.tooMuch, "DISCHARGE_CAPACITY", percent);
  const off = number(typed.UNCERTAINTY);
  if (off == null || off <= 0) return no(t.noUncertainty, "UNCERTAINTY", percent);
  const missing = protocol.requires.find((p) => number(typed[p]) == null);
  if (missing) return no(t.missing(text.test.values[missing]?.[0] ?? missing), missing, percent);
  const kept = outside(typed, protocol, rated);
  if (kept) return { ok: true, tone: "worn", says: kept, percent: null };
  const state = stateOf(percent);
  const agrees = last && Math.abs(last.capacityAh - ah) <= last.uncertaintyAh + off;
  const says =
    state === "weak"
      ? t.weak
      : state === "worn"
        ? last && !agrees && last.capacityAh > ah
          ? t.less
          : t.worn
        : last
          ? agrees
            ? t.like
            : t.unlike
          : t.good;
  return { ok: true, tone: state, says, percent };
}
