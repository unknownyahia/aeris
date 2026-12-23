import type { Health } from "@/api/types";

export type State = "good" | "worn" | "weak" | "none";

/** The limits of docs/how-it-works.md, in per cent. No expert has confirmed them. */
export const limits = { good: 80, worn: 60 };

/** The word follows the rounded number, so "80%" never stands next to "Worn". */
export function stateOf(percent: number | null | undefined): State {
  if (percent == null) return "none";
  const shown = Math.round(percent);
  return shown >= limits.good ? "good" : shown >= limits.worn ? "worn" : "weak";
}

/** Only a valid result has a number. Everything else is "Not enough data". */
export function percentOf(
  health: Pick<Health, "status" | "retentionPercent"> | null | undefined,
): number | null {
  return health?.status === "VALID" ? health.retentionPercent : null;
}

/** Marks for a ruler from 0 to `end`: at most nine numbers, with finer lines between them. */
export function ruler(end: number) {
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
  const step = steps.find((s) => end / s <= 9) ?? end / 5;
  const fine = step / ({ 1: 5, 2: 4, 5: 5 }[Number(String(step).replace(/[0.]/g, ""))] ?? 5);
  const tidy = (n: number) => Number(n.toFixed(6));
  const marks = Array.from({ length: Math.floor(tidy(end / fine)) + 1 }, (_, i) => tidy(i * fine));
  const isNumber = (at: number) => Math.abs(at / step - Math.round(at / step)) < 1e-6;
  return {
    step,
    marks: marks.map((at) => ({ at, long: isNumber(at) })),
    // The number next to the end gives way to "41 Ah when new".
    numbers: marks
      .filter((at) => isNumber(at) && end - at > step * 0.7)
      .map((at) => ({
        at,
        optional: Math.round(at / step) % 2 === 1 || end - at < step * 2.6,
      })),
  };
}
