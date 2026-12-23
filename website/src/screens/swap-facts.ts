import type { Part, Slot } from "@/api/types";
import { text } from "@/text";
import { plusMinus, type IconName } from "@/ui";
import { amount, daysBetween, longDay, percent } from "@/ui/format";
import { percentOf, stateOf } from "@/ui/health";

const t = text.swap.checks;

/** One line on the page before a swap. `stops` is for what AERIS would refuse. */
export type Check = {
  tone: "good" | "worn" | "weak";
  icon: IconName;
  title: string;
  about?: string;
  stops?: true;
};
/** Volts of a new battery of this model, by the number of the model. What the maker has not said is missing. */
export type Volts = Record<string, number | null | undefined>;
type Swap = {
  now: string;
  droneId: string;
  slot: Pick<Slot, "code" | "part">;
  /** What is in there now. */
  out: Part | null;
  next: Part;
  volts: Volts;
  /** The own organisation. */
  mine: string;
};

const good = (title: string, about?: string): Check => ({ tone: "good", icon: "check", title, about });
const look = (title: string, about?: string): Check => ({ tone: "worn", icon: "alert", title, about });
const danger = (title: string, about?: string): Check => ({ ...look(title, about), tone: "weak" });
const stop = (title: string, about?: string): Check => ({ ...danger(title, about), stops: true });

/** Two batteries of 51.8 and 52.2 V are the same to a drone. One of 44.4 V is not. */
const sameVolts = (a: number, b: number) => Math.abs(a - b) / Math.max(a, b) < 0.03;

function model({ out, next, volts }: Swap): Check[] {
  if (!out) return [];
  if (out.type.id === next.type.id) return [good(t.same, next.type.name)];
  const [now, before] = [volts[next.type.id], volts[out.type.id]];
  if (now == null || before == null) return [look(t.other, t.otherWhat(next.type.name, out.type.name))];
  return sameVolts(now, before)
    ? [good(t.sameVolts, t.insteadOf(next.type.name, out.type.name))]
    : [danger(t.volts(amount(now, 1), amount(before, 1)), t.voltsWhat)];
}
function health({ next, now }: Swap): Check[] {
  if (next.type.category !== "BATTERY") return [];
  const left = percentOf(next.health);
  if (left == null || !next.health?.measuredAt) return [look(t.never, t.neverWhat)];
  const [tested, exact] = [
    t.tested(daysBetween(next.health.measuredAt, now)),
    `${percent(left)} ${plusMinus(next.health) ?? ""}`,
  ];
  return [stateOf(left) === "weak" ? danger(t.weak(percent(left)), tested) : good(tested, exact)];
}
function place({ next, droneId, slot }: Swap): Check[] {
  const { state, drone, holder } = next.where;
  if (state === "RETIRED") return [stop(t.retired)];
  if (state === "WITH_OTHER_ORGANISATION") return [stop(t.away(holder?.name ?? ""), t.awayWhat)];
  if (!drone) return [good(t.free, t.freeWhere)];
  if (drone.id === droneId && drone.slot === slot.code) return [stop(t.here)];
  return [look(t.still(drone.code), t.stillWhat)];
}
/** A battery that somebody wants to recycle does not fly again, and one that needs a repair gets it first. */
function decision({ next, mine }: Swap): Check[] {
  const last = next.latestDecision;
  if (!last || last.organisation.id !== mine || last.outcomes.length) return [];
  const { ask } = text.routes[last.route];
  const day = longDay(last.decidedAt);
  if (["RECYCLE", "HARVEST"].includes(last.route))
    return [stop(t.decided(ask), t.decidedWhat(day, last.person?.name ?? null))];
  return ["REPAIR", "REFURBISH"].includes(last.route) ? [look(t.first(ask), t.firstWhat(day))] : [];
}

/** What a technician should know before the new one goes in. What stops it comes first. */
export function checksOf(swap: Swap): Check[] {
  const all = [...decision(swap), ...place(swap), ...model(swap), ...health(swap)];
  return [...all.filter((check) => check.stops), ...all.filter((check) => !check.stops)];
}
