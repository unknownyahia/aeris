import type { Leg } from "@/api/types";

// Where a simulated drone is. The backend has the same formula (flight/api/Leg.java) and sends only what the pilot does, so
// everything in between is worked out here, for every picture. Both are tested against docs/api/legs.json.

export type Place = Leg["place"];
/** The field reaches so far around the pad, in metres, and so high. */
export const edge = 25;
export const top = 12;
/** At this charge the drone stops and can only land, and at the other one it lands by itself (Autopilot.java). */
export const chargeLimit = 20;
export const chargeEmpty = 10;

const rad = Math.PI / 180;
const within = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));

/** How long the leg has gone on, in seconds. After its end it stays where it ended. */
function passed({ since, until }: Leg, at: number): number {
  const last = until === null ? at : Math.min(at, Date.parse(until));
  return Math.max(0, (last - Date.parse(since)) / 1000);
}

/** The place of the drone. `at` counts like `Date.now()`, on the clock of the server. */
export function placeAt(leg: Leg, at: number): Place {
  const { place, motion } = leg;
  const t = passed(leg, at);
  const before = place.heading * rad;
  const turn = motion.turn * rad;
  const after = before + turn * t;
  const straight = Math.abs(turn) < 1e-9;
  // How far the nose has pointed to the east and to the north, added up over the time.
  const sine = straight ? Math.sin(before) * t : (Math.cos(before) - Math.cos(after)) / turn;
  const cosine = straight ? Math.cos(before) * t : (Math.sin(after) - Math.sin(before)) / turn;
  return {
    east: within(place.east + motion.forward * sine + motion.sideways * cosine, -edge, edge),
    north: within(place.north + motion.forward * cosine - motion.sideways * sine, -edge, edge),
    height: within(place.height + motion.up * t, 0, top),
    heading: (((place.heading + motion.turn * t) % 360) + 360) % 360,
  };
}
export const chargeAt = (leg: Leg, at: number) => Math.max(0, leg.charge - leg.drain * passed(leg, at));
export const isOver = ({ until }: Leg, at: number) => until !== null && Date.parse(until) <= at;

/** The way of a leg as points, close enough together for a smooth line. */
export function pointsOf(leg: Leg, end: number): Place[] {
  const since = Date.parse(leg.since);
  const long = passed(leg, end);
  const still = !leg.motion.forward && !leg.motion.sideways && !leg.motion.up;
  // A straight line needs its two ends, and a curve a point for every five degrees.
  const curved = leg.motion.turn !== 0 && (leg.motion.forward !== 0 || leg.motion.sideways !== 0);
  const steps = still ? 1 : curved ? Math.max(1, Math.ceil((Math.abs(leg.motion.turn) * long) / 5)) : 1;
  return Array.from({ length: steps + 1 }, (_, i) => placeAt(leg, since + (long * 1000 * i) / steps));
}

/**
 * The clock of the server, seen from here. Every message says what it showed there when it left. The way here takes some
 * time and never less than none, so the message that seems to be the youngest is the one to believe.
 */
export class ServerClock {
  private ahead: number | null = null;
  constructor(private readonly own: () => number = Date.now) {}
  hear(now: string) {
    const ahead = Date.parse(now) - this.own();
    if (this.ahead === null || ahead > this.ahead) this.ahead = ahead;
  }
  now = () => this.own() + (this.ahead ?? 0);
}
