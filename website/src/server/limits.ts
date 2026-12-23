import { sha256 } from "./sealed";

const minute = 60_000;
/** More than this many people and addresses at once are not remembered. The oldest go first. */
const room = 10_000;

function keep<V>(all: Map<string, V>, key: string, value: V) {
  all.delete(key);
  if (all.size >= room) all.delete(all.keys().next().value!);
  all.set(key, value);
}

/** At most `most` requests in a minute. The minute begins with the first request. */
export class Limit {
  private readonly open = new Map<string, { until: number; used: number }>();
  constructor(
    private readonly most: number,
    private readonly now: () => number = Date.now,
  ) {}
  /** Counts one request. Gives back how many seconds to wait, and 0 when nobody has to. */
  take(who: string): number {
    const at = this.now();
    let now = this.open.get(who);
    if (!now || now.until <= at) keep(this.open, who, (now = { until: at + minute, used: 0 }));
    return ++now.used <= this.most ? 0 : Math.ceil((now.until - at) / 1000);
  }
}

/**
 * Counts what people ask for, and what addresses ask for that nobody has signed in at. A cookie proves nothing before
 * the database knows it, so until then its requests count for the address: thousands of invented cookies help nobody.
 */
export class Limits {
  private readonly people = new Map<string, { person: string; until: number }>();
  private readonly requests: Limit;
  private readonly signIns: Limit;
  private readonly labels: Limit;
  private readonly orders: Limit;
  constructor(
    /** The person behind a cookie, or nothing. */
    private readonly whose: (word: string) => Promise<string | null>,
    private readonly now: () => number = Date.now,
  ) {
    this.requests = new Limit(300, now);
    this.signIns = new Limit(30, now);
    this.labels = new Limit(30, now);
    this.orders = new Limit(900, now);
  }

  /** How many seconds this request has to wait, and 0 when it may go on. */
  async wait(path: string, address: string, word: string | undefined): Promise<number> {
    if (/^\/auth\/(signin|callback)$/.test(path)) return this.signIns.take(`${path} ${address}`);
    const id = word && sha256(word);
    const known = id && this.people.get(id);
    // Whoever steers a drone sends more than ten orders in a second. They do not count for the pages.
    const kind = path.endsWith("/flight/orders") ? this.orders : this.requests;
    if (known && known.until > this.now()) return kind.take(known.person);
    // Nobody walks through a workshop and scans more than that, and a program that collects labels gives up.
    const often = path.startsWith("/p/") ? this.labels.take(address) : 0;
    if (often) return often;
    const wait = this.requests.take(`address ${address}`);
    if (wait || !id) return wait;
    const person = await this.whose(word).catch(() => null);
    if (person) keep(this.people, id, { person, until: this.now() + 60 * minute });
    return 0;
  }
}

/**
 * Where a request comes from. The last entry is the one that the server in front of AERIS has written; whatever a
 * visitor writes there himself stands before it. A home or an office with IPv6 has many addresses that begin the same.
 */
export function addressOf(forwarded: string | null): string {
  const last = forwarded?.split(",").at(-1)?.trim() || "unknown";
  const four = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(last)?.[1];
  if (four) return four;
  if (!last.includes(":")) return last.slice(0, 64);
  const [before, after] = last.toLowerCase().split("::");
  const front = before.split(":").filter(Boolean);
  const back = after?.split(":").filter(Boolean) ?? [];
  const gap = after === undefined ? [] : Array<string>(Math.max(0, 8 - front.length - back.length)).fill("0");
  return [...front, ...gap, ...back].slice(0, 4).join(":");
}
