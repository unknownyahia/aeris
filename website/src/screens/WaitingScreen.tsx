"use client";
import { useState } from "react";
import { text } from "@/text";
import { Button, ButtonLink, Dialog, Done, Icon, Message, useOutbox } from "@/ui";
import { clock, longDay } from "@/ui/format";
import { outbox, type OutboxState, type Waiting } from "@/ui/outbox";
import { Link } from "@/ui/link";

const t = text.waiting;

export type WaitingViewData = Pick<OutboxState, "looked" | "mine" | "others" | "why" | "going"> & {
  now: string;
  onSend?: () => void;
  onDrop?: (key: string) => void;
};
/** What this phone keeps until it can send it, and what AERIS did not take. */
export function WaitingView(data: WaitingViewData) {
  const { looked, mine, others, why, going, now, onSend, onDrop } = data;
  const [away, setAway] = useState<Waiting | null>(null);
  const [waits, no] = [mine.filter((one) => !one.no), mine.filter((one) => one.no)];
  const at = (one: Waiting) =>
    longDay(one.at) === longDay(now) ? t.at(clock(one.at)) : t.on(longDay(one.at, now), clock(one.at));
  const row = (one: Waiting) => (
    <li className="a-line-icon" key={one.key}>
      <Icon name={one.icon} size={24} />
      <div>
        <p className="a-strong">{one.title}</p>
        <p className="a-note">{at(one)}</p>
        {one.no && (
          <>
            <p className="s-no">{one.no.mistakes?.[0]?.detail ?? text.errors[one.no.code]}</p>
            <p className="a-actions">
              <Link className="a-link" href={one.page}>
                {t.look}
              </Link>
              <button type="button" className="a-link" onClick={() => setAway(one)}>
                {t.drop}
              </button>
            </p>
          </>
        )}
      </div>
    </li>
  );
  return (
    <main className="a-phone" id="content">
      <header className={waits.length ? "s-no-signal" : "a-phone-head"}>
        <h1 className="a-title">{waits.length ? (why ? t.why[why] : t.title) : no.length ? t.no : t.here}</h1>
        {waits.length > 0 && <p>{why === "signIn" ? t.leadSignIn : t.lead}</p>}
      </header>
      <div className="a-phone-body">
        {looked && !mine.length && (
          <Done level={2} title={t.empty}>
            {t.emptyWhat}
          </Done>
        )}
        {no.length > 0 && (
          <section>
            {waits.length > 0 && <h2 className="a-heading">{t.no}</h2>}
            <ul className="a-lines">{no.map(row)}</ul>
          </section>
        )}
        {waits.length > 0 && (
          <section>
            <h2 className="a-heading">{t.list(waits.length)}</h2>
            <ul className="a-lines">
              {waits.map(row)}
              <li className="a-note">{t.both}</li>
            </ul>
          </section>
        )}
        {others.length > 0 && <Message tone="worn" title={t.others} />}
      </div>
      <div className="a-phone-end">
        {waits.length > 0 ? (
          <Button kind="main" icon={going ? undefined : "signal"} wide disabled={going} onClick={onSend}>
            {going ? t.sending : t.send}
          </Button>
        ) : (
          <ButtonLink kind="main" wide href="/">
            {t.back}
          </ButtonLink>
        )}
      </div>
      <Dialog
        open={away !== null}
        title={t.dropSure(away?.title ?? "")}
        onClose={() => setAway(null)}
        actions={
          <>
            <Button
              kind="main"
              onClick={() => {
                if (away) onDrop?.(away.key);
                setAway(null);
              }}
            >
              {t.drop}
            </Button>
            <Button onClick={() => setAway(null)}>{text.actions.cancel}</Button>
          </>
        }
      >
        <p>{t.dropWhat}</p>
      </Dialog>
    </main>
  );
}

/** Takes the place of a form that could not go out yet, and is a page of its own. */
export function WaitingScreen() {
  const box = useOutbox();
  return (
    <WaitingView
      {...box}
      now={new Date().toISOString()}
      onSend={() => outbox().go()}
      onDrop={(key) => outbox().drop(key)}
    />
  );
}
