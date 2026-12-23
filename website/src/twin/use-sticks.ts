import { useEffect, useMemo, useState } from "react";
import { still, type Sticks } from "./radio";
import { middle, type Push } from "./Stick";

type Side = "left" | "right";
/** What each key does: which stick, and in which direction. */
const keys: Record<string, [Side, number, number]> = {
  KeyW: ["left", 0, 1],
  KeyS: ["left", 0, -1],
  KeyA: ["left", -1, 0],
  KeyD: ["left", 1, 0],
  ArrowUp: ["right", 0, 1],
  ArrowDown: ["right", 0, -1],
  ArrowLeft: ["right", -1, 0],
  ArrowRight: ["right", 1, 0],
};

/**
 * Two sticks, pushed with the keyboard or pulled by hand.
 *
 * @param on whether the drone listens to them now
 * @param steer gets every new position
 * @param stop is what Escape does, and the space bar when no button has the focus. Without it, the keys do nothing.
 */
export function useSticks(on: boolean, steer: (sticks: Sticks) => void, stop?: () => void) {
  const [pressed, setPressed] = useState<string[]>([]);
  const [pulled, setPulled] = useState({ left: middle, right: middle });
  const pushed = useMemo(() => {
    const sum = { left: { ...middle }, right: { ...middle } };
    for (const key of pressed) {
      const [side, x, y] = keys[key];
      sum[side].x += x;
      sum[side].y += y;
    }
    return sum;
  }, [pressed]);

  useEffect(() => {
    // A hand counts more than a key.
    const of = (side: Side): Push => (pulled[side].x || pulled[side].y ? pulled[side] : pushed[side]);
    const [left, right] = [of("left"), of("right")];
    steer(on ? { forward: right.y, sideways: right.x, up: left.y, turn: left.x } : still);
  }, [on, pulled, pushed, steer]);

  useEffect(() => {
    if (!on && !stop) return;
    const down = (event: KeyboardEvent) => {
      const place = event.target as HTMLElement;
      if (event.ctrlKey || event.metaKey || event.altKey || place.closest("input, textarea, select")) return;
      if (stop && (event.code === "Escape" || (event.code === "Space" && !place.closest("button, a")))) {
        event.preventDefault();
        if (!event.repeat) stop();
      }
      if (!on || !Object.hasOwn(keys, event.code)) return;
      event.preventDefault();
      if (!event.repeat) setPressed((now) => [...now.filter((key) => key !== event.code), event.code]);
    };
    const up = (event: KeyboardEvent) => setPressed((now) => now.filter((key) => key !== event.code));
    // Whoever goes to another window lets go of everything.
    const leave = () => setPressed([]);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", leave);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", leave);
    };
  }, [on, stop]);

  const pull = (side: Side) => (push: Push) => setPulled((now) => ({ ...now, [side]: push }));
  return { pushed, pull };
}
