import type { FlightOrder, LegNews } from "@/api/types";
import type { Result } from "@/api/result";

/** How far the sticks are pushed: from -1 to 1. */
export type Sticks = { forward: number; sideways: number; up: number; turn: number };
export const still: Sticks = { forward: 0, sideways: 0, up: 0, turn: 0 };
type Way = keyof Sticks;
const ways = Object.keys(still) as Way[];
const same = (a: Sticks, b: Sticks) => ways.every((way) => a[way] === b[way]);

/** Two orders to steer are at least so far apart, in milliseconds. */
const pace = 90;
/** While a stick is held, AERIS hears so again in time. After three seconds of silence the drone keeps its place. */
const reminder = 1200;

/**
 * Carries the orders of a pilot to the drone. Orders to steer go one after the other, and only the newest one counts: with
 * a slow connection the drone does less, but never something old. Every other order goes at once.
 */
export class Radio {
  private wish = still;
  private told = still;
  private at = -Infinity;
  private onTheWay = false;
  /** After a stop, or after a no, the sticks have to go back to the middle first. */
  private deaf = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly send: (order: FlightOrder) => Promise<Result<LegNews>>,
    private readonly heard: (answer: Result<LegNews>, order: FlightOrder["order"]) => void,
    private readonly now: () => number = Date.now,
  ) {}

  steer(sticks: Sticks) {
    if (this.deaf && !same(sticks, still)) return;
    this.deaf = false;
    this.wish = sticks;
    void this.next();
  }

  async order(order: Exclude<FlightOrder["order"], "STEER">, charge?: number) {
    this.rest();
    this.heard(await this.send({ order, ...(charge ? { charge } : {}) }), order);
  }

  private rest() {
    this.deaf = !same(this.wish, still);
    this.wish = this.told = still;
    clearTimeout(this.timer);
  }

  private async next() {
    clearTimeout(this.timer);
    if (this.onTheWay) return;
    const fresh = !same(this.wish, this.told);
    if (!fresh && same(this.wish, still)) return;
    const wait = this.at + (fresh ? pace : reminder) - this.now();
    if (wait > 0) {
      this.timer = setTimeout(() => void this.next(), wait);
      return;
    }
    this.onTheWay = true;
    this.at = this.now();
    this.told = this.wish;
    const answer = await this.send({ order: "STEER", ...this.told });
    this.onTheWay = false;
    // Somebody has pressed Stop in between. Then nobody needs to know that this order came too late.
    if (this.deaf || (!answer.ok && same(this.wish, still))) return;
    this.heard(answer, "STEER");
    if (!answer.ok) this.rest();
    void this.next();
  }

  end() {
    this.rest();
  }
}

/** Sends an order from the page of a drone. */
export const from =
  (drone: string, organisation: string) =>
  async (order: FlightOrder): Promise<Result<LegNews>> => {
    try {
      const answer = await fetch(`/drones/${drone}/flight/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organisation, ...order }),
        // An order that takes so long is of no use any more.
        signal: AbortSignal.timeout(5000),
      });
      const said = (await answer.json()) as Result<LegNews> | { code: "TOO_MANY_REQUESTS" };
      return "ok" in said ? said : { ok: false, code: said.code };
    } catch {
      return { ok: false, code: "UNEXPECTED" };
    }
  };
