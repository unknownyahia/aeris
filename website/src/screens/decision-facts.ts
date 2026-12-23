import type { Decision, Outcome, Part, Permission, Route, YearInNumbers } from "@/api/types";
import { amount, latinDigits } from "@/ui/format";

// Small, tested rules about decisions. The backend checks everything again.

/** Only the owner of a battery decides, and not when somebody has taken it out of use. */
export const mayDecide = (
  part: Pick<Part, "owner" | "retiredAt">,
  organisationId: string,
  may: Permission[],
) => may.includes("DECIDE") && part.owner.id === organisationId && !part.retiredAt;

export type How = "good" | "better" | "worse" | "open";
/** The last word counts. Whatever nobody has done says nothing about the decision. */
export function how(outcomes: Pick<Outcome, "outcome">[]): How {
  const last = outcomes[outcomes.length - 1]?.outcome;
  return !last || last === "NOT_CARRIED_OUT"
    ? "open"
    : last === "AS_EXPECTED"
      ? "good"
      : last === "BETTER"
        ? "better"
        : "worse";
}

const ninetyDays = 90 * 86_400_000;
/** The day on which AERIS asks how it turned out. */
export const askedOn = (decidedAt: string) => new Date(Date.parse(decidedAt) + ninetyDays).toISOString();

/** The decisions of a year that somebody has looked back at, and how many of them were right. */
export function judged(routes: YearInNumbers["routes"]) {
  const sum = (pick: (r: YearInNumbers["routes"][number]) => number) =>
    routes.reduce((all, r) => all + pick(r), 0);
  const well = sum((r) => r.asExpected + r.better);
  const worse = sum((r) => r.worse);
  const all = sum((r) => r.asExpected + r.better + r.worse + r.notCarriedOut + r.open);
  return { all, well, judged: well + worse, open: all - well - worse };
}

/** Decisions with the same route next to each other, the most frequent first. */
export function byRoute(decisions: Decision[]): { route: Route; list: Decision[] }[] {
  const routes = new Map<Route, Decision[]>();
  for (const d of decisions) routes.set(d.route, [...(routes.get(d.route) ?? []), d]);
  return [...routes].map(([route, list]) => ({ route, list })).sort((a, b) => b.list.length - a.list.length);
}

/**
 * An amount of money as people write it: 4,800 or -1,150 or 12.50. A comma with three digits behind it stands between
 * thousands, with one or two digits it stands before the cents. Nothing else is guessed.
 */
export function moneyOf(typed: string): number | null {
  const words = latinDigits(typed).trim().replace(/^[−–]/, "-").replace(/\s/g, "");
  if (/^-?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(words)) return Number(words.replaceAll(",", ""));
  if (/^-?\d+([.,]\d{1,2})?$/.test(words)) return Number(words.replace(",", "."));
  return null;
}
/** "QAR 4,800", without a minus: the word next to it says whether it was saved or lost. */
export const money = ({ amount: value, currency }: { amount: number; currency: string }) =>
  `${currency} ${amount(Math.abs(value))}`;
/** For a column of numbers: "QAR −1,150" */
export const moneyInTable = (saved: { amount: number; currency: string }) =>
  `${saved.currency} ${amount(saved.amount).replace("-", "−")}`;
