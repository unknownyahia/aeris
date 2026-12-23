import type { Pool, PoolClient } from "pg";
import { reason } from "./answers";
import { log } from "./log";
import { fingerprint, randomText, seal, sha256, unseal } from "./sealed";
import { SignInRefused, type Account, type Tokens } from "./sign-in-service";

/**
 * Sessions of people. The browser holds only a random word. The tokens lie in the database, encrypted, and are found
 * by the fingerprint of that word. So a stolen backup opens nothing, and signing out works at once.
 */
export const limits = {
  /** A session ends after 12 hours in any case ... */
  whole: 12 * 3600_000,
  /** ... or after an hour in which the person did nothing. */
  idle: 60 * 60_000,
  /** Tokens are renewed a minute before they end. */
  renewBefore: 60_000,
  /** Use is written down once a minute at most. */
  note: 60_000,
};
export type Session = {
  id: string;
  account: Account;
  access: string;
  /** When the person did something the last time. */
  seen: number;
  /** When the session ends if nothing happens any more. */
  ends: number;
  /** When it ends in any case. */
  last: number;
};

/** What sessions need from the sign-in service. Tests bring their own. */
type Service = {
  renew: (refresh: string, now: number) => Promise<Tokens>;
  leave: (refresh: string) => Promise<void>;
};
type Row = {
  id_sha256: string;
  issuer: string;
  subject: string;
  tokens: Buffer;
  last_seen_at: Date;
  ends_at: Date;
};
const columns = "id_sha256, issuer, subject, tokens, last_seen_at, ends_at";
const endOf = (row: Row) => Math.min(row.ends_at.getTime(), row.last_seen_at.getTime() + limits.idle);

/** With another key than before, the old sessions cannot be opened any more. Those people sign in again. */
function tokensOf(row: Pick<Row, "id_sha256" | "tokens">): Tokens | null {
  try {
    return unseal<Tokens>(row.tokens, `session ${row.id_sha256}`);
  } catch {
    return null;
  }
}
const sealFor = (id: string, tokens: Tokens) => seal(tokens, `session ${id}`);
const sessionOf = (row: Row, tokens: Tokens): Session => ({
  id: row.id_sha256,
  account: { issuer: row.issuer, subject: row.subject },
  access: tokens.access,
  seen: row.last_seen_at.getTime(),
  ends: endOf(row),
  last: row.ends_at.getTime(),
});

/** What the page may know about the session. Milliseconds, so a wrong clock in the browser does no harm. */
export const stateOf = (session: Session, now = Date.now()) => ({
  left: Math.max(0, session.ends - now),
  /** At the end of the twelve hours, being there does not help. */
  final: session.last - session.ends < 1000,
  who: fingerprint(session.account),
});

export class Sessions {
  /** Requests of the same person that need new tokens at the same moment share one renewal. */
  private readonly renewing = new Map<string, Promise<Session | null>>();

  constructor(
    private readonly database: Pool,
    private readonly service: Service,
    private readonly now: () => number = Date.now,
  ) {}

  /**
   * A new session. The word goes into the cookie and is not kept anywhere else. `before` is the word of an older
   * session in the same browser. Its row goes, and the sign-in service is not told: it may be the same session there.
   */
  async begin(account: Account, tokens: Tokens, before?: string): Promise<string> {
    if (before) await this.database.query("DELETE FROM web.session WHERE id_sha256 = $1", [sha256(before)]);
    const word = randomText();
    const id = sha256(word);
    const now = this.now();
    await this.database.query(
      `INSERT INTO web.session (id_sha256, issuer, subject, sign_in_session, tokens, created_at, last_seen_at, ends_at)
       VALUES ($1, $2, $3, $4, $5, $6, $6, $7)`,
      [
        id,
        account.issuer,
        account.subject,
        account.session ?? null,
        sealFor(id, tokens),
        new Date(now),
        new Date(now + limits.whole),
      ],
    );
    return word;
  }

  /** The session behind a cookie, with an access token that is good for at least another minute. */
  async open(word: string | undefined): Promise<Session | null> {
    if (!word || !/^[\w-]{43}$/.test(word)) return null;
    const id = sha256(word);
    const { rows } = await this.database.query<Row>(
      `SELECT ${columns} FROM web.session WHERE id_sha256 = $1`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    const tokens = tokensOf(row);
    if (!tokens || endOf(row) <= this.now()) {
      await this.end(id);
      return null;
    }
    if (tokens.accessEnds - this.now() > limits.renewBefore) return sessionOf(row, tokens);
    let running = this.renewing.get(id);
    if (!running) {
      running = this.renewed(id).finally(() => this.renewing.delete(id));
      this.renewing.set(id, running);
    }
    return running;
  }

  /** The person behind a cookie. Only for counting requests: it opens nothing and does not say whether the time is over. */
  async whose(word: string): Promise<Account | null> {
    const { rows } = await this.database.query<Account>(
      "SELECT issuer, subject FROM web.session WHERE id_sha256 = $1",
      [sha256(word)],
    );
    return rows[0] ?? null;
  }

  /** The person did something, so the hour begins again. Gives back the session as it is now, or nothing. */
  async seen(session: Session): Promise<Session | null> {
    if (this.now() - session.seen < limits.note) return session;
    const { rows } = await this.database.query<Row>(
      `UPDATE web.session SET last_seen_at = greatest(last_seen_at, $2) WHERE id_sha256 = $1 RETURNING ${columns}`,
      [session.id, new Date(this.now())],
    );
    return rows[0] ? { ...session, seen: rows[0].last_seen_at.getTime(), ends: endOf(rows[0]) } : null;
  }

  /** Ends one session, here and at the sign-in service. The next person at this computer needs a password. */
  async end(id: string): Promise<void> {
    const { rows } = await this.database.query<Row>(
      `DELETE FROM web.session WHERE id_sha256 = $1 RETURNING ${columns}`,
      [id],
    );
    await this.tell(rows);
  }

  /** Where this person is signed in, the last used first. */
  async of({ issuer, subject }: Account): Promise<{ id: string; began: number; seen: number }[]> {
    const now = this.now();
    const { rows } = await this.database.query<Row & { created_at: Date }>(
      `SELECT id_sha256, created_at, last_seen_at FROM web.session
       WHERE issuer = $1 AND subject = $2 AND ends_at > $3 AND last_seen_at > $4 ORDER BY last_seen_at DESC LIMIT 50`,
      [issuer, subject, new Date(now), new Date(now - limits.idle)],
    );
    return rows.map((row) => ({
      id: row.id_sha256,
      began: row.created_at.getTime(),
      seen: row.last_seen_at.getTime(),
    }));
  }

  /** Ends every session of this person except this one, for example after a phone was lost. */
  async endOthers({ id, account }: Session): Promise<number> {
    const { rows } = await this.database.query<Row>(
      `DELETE FROM web.session WHERE issuer = $1 AND subject = $2 AND id_sha256 <> $3 RETURNING ${columns}`,
      [account.issuer, account.subject, id],
    );
    await this.tell(rows);
    return rows.length;
  }

  /** Somebody signed out elsewhere. That ends the same session here, or all of the person when it names none. */
  async endElsewhere({ issuer, subject, session }: Account): Promise<number> {
    const { rowCount } = await this.database.query(
      `DELETE FROM web.session WHERE issuer = $1 AND ${session ? "sign_in_session" : "subject"} = $2`,
      [issuer, session ?? subject],
    );
    return rowCount ?? 0;
  }

  /** Removes what is over. Runs every hour. */
  async sweep(): Promise<number> {
    const now = this.now();
    const { rows } = await this.database.query<Row>(
      `DELETE FROM web.session WHERE ends_at <= $1 OR last_seen_at <= $2 RETURNING ${columns}`,
      [new Date(now), new Date(now - limits.idle)],
    );
    await this.tell(rows);
    return rows.length;
  }

  /** The session is gone in any case. When the sign-in service does not answer, its own time limit ends it there. */
  private async tell(rows: Row[]) {
    for (const row of rows) {
      const refresh = tokensOf(row)?.refresh;
      if (refresh)
        await this.service
          .leave(refresh)
          .catch((problem) =>
            log.warn("The sign-in service did not hear about a sign-out", { reason: reason(problem) }),
          );
    }
  }

  /**
   * A refresh token works once. The row stays locked until the new one is saved, so a second server waits and then
   * finds fresh tokens instead of using the old one again.
   */
  private async renewed(id: string): Promise<Session | null> {
    const client = await this.database.connect();
    try {
      await client.query("BEGIN");
      const answer = await this.renewLocked(client, id);
      await client.query("COMMIT");
      return answer;
    } catch (problem) {
      await client.query("ROLLBACK").catch(() => {});
      throw problem;
    } finally {
      client.release();
    }
  }
  private async renewLocked(client: PoolClient, id: string): Promise<Session | null> {
    const { rows } = await client.query<Row>(
      `SELECT ${columns} FROM web.session WHERE id_sha256 = $1 FOR UPDATE`,
      [id],
    );
    const row = rows[0];
    const tokens = row && tokensOf(row);
    if (!tokens) return null;
    const now = this.now();
    if (tokens.accessEnds - now > limits.renewBefore) return sessionOf(row, tokens); // another server was faster
    let fresh: Tokens;
    try {
      if (!tokens.refresh) throw new SignInRefused("There is nothing to renew with");
      fresh = await this.service.renew(tokens.refresh, now);
    } catch (problem) {
      if (problem instanceof SignInRefused) {
        await client.query("DELETE FROM web.session WHERE id_sha256 = $1", [id]);
        return null;
      }
      // The sign-in service does not answer. The old token may still work for some seconds.
      if (tokens.accessEnds - now > 5000) return sessionOf(row, tokens);
      throw problem;
    }
    const kept = { ...fresh, refresh: fresh.refresh ?? tokens.refresh };
    await client.query("UPDATE web.session SET tokens = $2 WHERE id_sha256 = $1", [id, sealFor(id, kept)]);
    return sessionOf(row, kept);
  }
}
