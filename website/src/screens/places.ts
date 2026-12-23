import type { Drone, Slot } from "@/api/types";
import type { Shown } from "@/twin/inspect";
import type { Pack } from "@/twin/drone";
import { percentOf, stateOf } from "@/ui/health";

/** What lies in a place for a battery, as the drone in space shows it. */
export const packOf = ({ part, health }: Slot): Pack => {
  const left = percentOf(health);
  return part && { code: part.code, left, tone: left == null ? "none" : stateOf(left) };
};
/** The drone in space: its motors, its batteries and what lies in their places. */
export function shownOf({ slots }: Drone): Shown {
  const codes = (category: Slot["category"]) =>
    slots.filter((slot) => slot.category === category).map((slot) => slot.code);
  return {
    motors: codes("MOTOR"),
    batteries: codes("BATTERY"),
    packs: slots.filter((slot) => slot.category === "BATTERY").map(packOf),
  };
}
