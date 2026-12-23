import type { Result } from "@/api/result";
import type { StoredFile } from "@/api/types";
import { sendFile } from "./send-file";
import { shelf, type Shelf } from "./keep";

/** A photo or a report that goes along: with its number when AERIS has it already, or the file itself. */
export type Enclosed = { name: string; id?: string; file?: File };
/** What a person has saved in a form, ready to go. */
export type Parcel = {
  kind: "test" | "swap";
  /** The little picture in the list of what waits. */
  icon: "swap" | "bench" | "camera" | "edit";
  /** For the list of what waits: "BAT-0144 into AX-07". */
  title: string;
  /** Where somebody looks again when AERIS says no. */
  page: string;
  /** The battery or the place, and the form. A new one about the same takes the place of one that AERIS did not take. */
  about: string;
  /** What stood in the form (`useTyped`). It is there again when AERIS says no. */
  typed?: unknown;
  /** The battery, or the place in a drone with the version that the person has seen. */
  to: Record<string, string>;
  content: object;
  files?: Enclosed[];
};
export type No = Extract<Result<unknown>, { ok: false }>;
export type Waiting = Parcel & {
  /** The same with every try, so AERIS stores it once. */
  key: string;
  at: string;
  organisation: string;
  /** Who wrote it, as a fingerprint. Nobody else's name may ever stand next to it. */
  person: string;
  /** AERIS has said no, and a person has to look at it. */
  no?: No;
};
/** Why something does not go out: no signal, AERIS has trouble, or somebody has to sign in again. */
export type Why = "signal" | "trouble" | "signIn";
/** What pages show. A new one with every change. */
export type OutboxState = {
  /** The browser has said what it keeps. Before that, nobody may say that nothing waits. */
  looked: boolean;
  /** What the person who is signed in has written and what has not gone out, the oldest first. */
  mine: Waiting[];
  others: Waiting[];
  why: Why | null;
  going: boolean;
  /** Went out on its own just now, without a form that waited for the answer. */
  sent: Waiting | null;
  /** A form on this page says already that something waits. */
  shown: boolean;
};
export const nothingWaits: OutboxState = {
  ...{ looked: false, mine: [], others: [], why: null, going: false, sent: null, shown: false },
};
type Post = (parcel: Waiting, fileIds: string[]) => Promise<Result<unknown> | Why>;
type Bring = (organisation: string, file: File) => Promise<Result<StoredFile> | Why>;

/** Seconds until the next try. A signal that comes back starts one at once. */
const pauses = [5, 10, 20, 40, 60];

/**
 * Everything that a person saves on the phone goes through here. It is kept in the browser first and sent then, so a
 * lost signal, a locked phone or a closed browser loses nothing. Whoever waits for the answer gets it, also an hour later.
 * What stood in the form comes along, and never stays there too: the same test would go out twice.
 */
export class Outbox {
  state = nothingWaits;
  private list: Waiting[] = [];
  private why: Why | null = null;
  private sent: Waiting | null = null;
  private person = "";
  private looked = false;
  private readonly forms = new Map<string, { done: (answer: Result<unknown>) => void; waits: () => void }>();
  private readonly watching = new Set<() => void>();
  private going: Promise<void> | null = null;
  private again = false;
  private tries = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly shelf: Shelf,
    private readonly typed: Shelf,
    private readonly post: Post,
    private readonly bring: Bring,
    private readonly now: () => number = Date.now,
  ) {}

  readonly watch = (tell: () => void) => {
    this.watching.add(tell);
    return () => void this.watching.delete(tell);
  };
  private tell() {
    this.state = {
      looked: this.looked,
      mine: this.mine,
      others: this.list.filter((one) => one.person !== this.person),
      why: this.why,
      going: !!this.going,
      sent: this.sent,
      shown: this.forms.size > 0,
    };
    this.watching.forEach((tell) => tell());
  }
  private get mine() {
    return this.list.filter((one) => one.person === this.person);
  }

  /** Says who is signed in, and sends what is still here from the last time. */
  async start(person: string) {
    this.person = person;
    await this.look();
    if (this.mine.some((one) => !one.no)) await this.go();
  }
  private async look() {
    const kept = (await this.shelf.all()) as Waiting[];
    this.looked = true;
    // What this browser could not keep is still in this window.
    const here = this.list.filter((one) => this.forms.has(one.key) && !kept.some((k) => k.key === one.key));
    this.list = [...kept, ...here].sort((a, b) => a.at.localeCompare(b.at));
    this.tell();
  }
  private async change(one: Waiting) {
    this.list = this.list.map((other) => (other.key === one.key ? one : other));
    await this.shelf.put(one.key, one);
    this.tell();
  }
  /** Takes something off the list: it has gone out, or nobody wants it any more. */
  async drop(key: string) {
    this.list = this.list.filter((one) => one.key !== key);
    await this.shelf.remove(key);
    this.tell();
  }

  /** Somebody signs out. What somebody else has written here stays, because it has to go out as well. */
  async leave() {
    clearTimeout(this.timer);
    await this.typed.clear();
    for (const one of this.mine) await this.drop(one.key);
  }

  /**
   * Keeps it and sends it. `answer` is what AERIS says, whenever that is. `waits` is called when it does not go out at
   * once, and `leave` when the form is gone and nobody waits for the answer any more.
   */
  give(parcel: Parcel, organisation: string, waits: () => void) {
    const key = crypto.randomUUID();
    const at = new Date(this.now()).toISOString();
    const one: Waiting = {
      ...parcel,
      ...{ key, at, organisation, person: this.person },
    };
    const answer = new Promise<Result<unknown>>((done) => this.forms.set(key, { done, waits }));
    const before = this.mine.filter((other) => other.no && other.about === one.about);
    this.list = [...this.list.filter((other) => !before.includes(other)), one];
    void this.shelf
      .put(key, one)
      .then(() => Promise.all(before.map((other) => this.shelf.remove(other.key))))
      .then(() => this.typed.remove(one.about))
      .then(() => this.go());
    return { answer, leave: () => void (this.forms.delete(key) && this.tell()) };
  }

  /** Tries everything once, one after the other: what was done first is written down first. */
  go(): Promise<void> {
    this.again = !!this.going;
    this.going ??= this.round().finally(() => {
      this.going = null;
      this.tell();
      if (this.again) void this.go();
    });
    return this.going;
  }
  private async round() {
    this.again = false;
    clearTimeout(this.timer);
    let why: Why | null = null;
    this.sent = null;
    for (const one of this.mine.filter((x) => !x.no)) {
      const answer = await this.deliver(one);
      if (typeof answer === "string") {
        why = answer;
        this.forms.get(one.key)?.waits();
        // Trouble can be about this one thing. Without a signal or a session, nothing goes.
        if (answer === "trouble") continue;
        break;
      }
      const form = this.forms.get(one.key);
      this.forms.delete(one.key);
      if (answer.ok || form) await this.drop(one.key);
      else await this.giveBack({ ...one, no: answer });
      if (answer.ok && !form) this.sent = one;
      form?.done(answer);
      this.tell();
    }
    this.why = why;
    this.tries = why ? this.tries + 1 : 0;
    if (why)
      this.timer = setTimeout(() => void this.go(), 1000 * pauses[Math.min(this.tries, pauses.length) - 1]);
    this.tell();
  }

  /** Nobody waits for this answer any more. It stays in the list, and the form is as it was when somebody opens it. */
  private async giveBack(one: Waiting) {
    if (one.typed && !(await this.typed.get(one.about)))
      await this.typed.put(one.about, { at: Date.parse(one.at), value: one.typed });
    await this.change(one);
  }

  private async deliver(one: Waiting): Promise<Result<unknown> | Why> {
    const files = [...(one.files ?? [])];
    for (const [i, { name, id, file }] of files.entries()) {
      if (id || !file) continue;
      const stored = await this.bring(one.organisation, file);
      if (typeof stored === "string") return stored;
      if (!stored.ok) return { ...stored, field: "files" };
      if (stored.value.state === "BLOCKED") return { ok: false, code: "FILE_BLOCKED", field: "files" };
      files[i] = { name, id: stored.value.id };
      one = { ...one, files };
      await this.change(one);
    }
    return this.post(
      one,
      files.flatMap(({ id }) => (id ? [id] : [])),
    );
  }
}

/** Hands one thing to the server of the website (`src/server/send.ts`). */
async function post(one: Waiting, fileIds: string[]): Promise<Result<unknown> | Why> {
  const { kind, key, organisation, person, to, content } = one;
  try {
    const answer = await fetch("/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind, key, organisation, person, to, content, fileIds }),
      signal: AbortSignal.timeout(25_000),
    });
    if (answer.status === 401) return "signIn";
    return answer.ok || answer.status === 422 ? ((await answer.json()) as Result<unknown>) : "trouble";
  } catch {
    return "signal";
  }
}
async function bring(organisation: string, file: File): Promise<Result<StoredFile> | Why> {
  const answer = await sendFile(organisation, file).answer;
  if (answer === "lost") return "signal";
  if (answer.ok) return answer;
  if (answer.code === "SIGN_IN_REQUIRED") return "signIn";
  return ["UNEXPECTED", "TOO_MANY_REQUESTS"].includes(answer.code) ? "trouble" : answer;
}

let one: Outbox | undefined;
/** The one of this window. Only for the browser. */
export const outbox = () => (one ??= new Outbox(shelf("waiting"), shelf("typed"), post, bring));
