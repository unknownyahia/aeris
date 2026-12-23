import { product } from "@/text/product";
import { log } from "./log";

const minutes = (n: number) => n * 60_000;

/**
 * Looks after the backend, because a program that is gone cannot say so itself. It tells somebody after two minutes, once,
 * and again when it is over. As long as the backend runs, it reports everything else (docs/operations.md).
 */
export class BackendWatch {
  private since?: number;
  private told = false;

  constructor(
    private readonly runs: () => Promise<boolean>,
    private readonly tell: (body: object) => Promise<boolean>,
  ) {}

  async look(now = Date.now()): Promise<void> {
    if (await this.runs()) {
      if (this.since != null && this.told) {
        const lasted = Math.max(1, Math.round((now - this.since) / minutes(1)));
        if (!(await this.say("over", `It lasted ${lasted} minutes.`))) return;
      }
      this.since = undefined;
      this.told = false;
      return;
    }
    this.since ??= now;
    if (this.told || now - this.since < minutes(2)) return;
    this.told = await this.say("problem", "The backend does not answer.");
  }

  private say(state: "problem" | "over", detail: string): Promise<boolean> {
    const rule = "backend-gone";
    if (state === "over") log.info(`ALERT over: ${rule}`, { detail });
    else log.error(`ALERT ${rule}`, { detail });
    return this.tell({
      text: `${product}${state === "over" ? ": over again." : ":"} ${detail} (${rule})`,
      rule,
      state,
      detail,
      since: new Date(this.since!).toISOString(),
      whatToDo: `docs/operations.md, ${rule}`,
    });
  }
}

/** Sends one message to the address from the settings. Without an address the log is the only place. */
export async function post(address: string | undefined, body: object): Promise<boolean> {
  if (!address) return true;
  try {
    const answer = await fetch(address, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
    return answer.ok;
  } catch {
    // The address can hold a password, so it never goes into the log.
    log.warn("An alert did not arrive");
    return false;
  }
}
