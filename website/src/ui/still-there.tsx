"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { text } from "@/text";
import { Button } from "./controls";
import { Dialog } from "./dialog";
import { clock } from "./format";
import { SignOut } from "./sign-out";

/** What the server says about the session, in milliseconds that are left. */
export type SessionState = { left: number; final: boolean; who: string };
/** Windows of the same browser tell each other what happened. */
export type SessionNews = ({ is: "longer" } & SessionState) | { is: "gone" } | { is: "back" };
export const sessionChannel = "aeris-session";
/** A form found out that nobody is signed in any more. */
export const sessionLost = "aeris-session-lost";

/** Two minutes before the end the page asks. */
const ask = 2 * 60_000;
/** Use is reported once a minute. */
const every = 60_000;

export type Asking = "ask" | "final" | "over" | null;
export const whatToAsk = (left: number, final: boolean): Asking =>
  left <= 0 ? "over" : left > ask ? null : final ? "final" : "ask";

/** The question itself. It covers the page and changes nothing on it, so everything that was typed stays. */
export function StillThereDialog({
  asking,
  until,
  onStay,
  onAgain,
  onLater,
}: {
  asking: Asking;
  until: string;
  onStay: () => void;
  onAgain: () => void;
  onLater: () => void;
}) {
  const t = text.session;
  const again = (
    <Button kind="main" onClick={onAgain}>
      {t.again}
    </Button>
  );
  return (
    <Dialog
      open={asking !== null}
      title={asking === "ask" ? t.ask : asking === "final" ? t.final : t.over}
      locked={asking === "over"}
      onClose={() => (asking === "ask" ? onStay() : asking === "final" && onLater())}
      actions={
        asking === "ask" ? (
          <>
            <Button kind="main" onClick={onStay}>
              {t.stay}
            </Button>
            <SignOut>
              <Button type="submit">{t.leave}</Button>
            </SignOut>
          </>
        ) : asking === "final" ? (
          <>
            {again}
            <Button onClick={onLater}>{t.later}</Button>
          </>
        ) : (
          again
        )
      }
    >
      <p>{asking === "ask" ? t.askWhy(until) : asking === "final" ? t.finalWhy(until) : t.overWhy}</p>
    </Dialog>
  );
}

/** Keeps the session while somebody works, and asks two minutes before it ends. */
export function StillThere({ start }: { start: SessionState }) {
  const now = useRef({ ends: 0, final: start.final, told: 0, dismissed: false });
  const [asking, setAsking] = useState<Asking>(null);
  const [until, setUntil] = useState("");

  const learn = useCallback(
    (state: SessionState | null) => {
      const at = now.current;
      if (state && state.who !== start.who) {
        // Somebody else signed in. This page belongs to the first person, so it is loaded again.
        window.location.reload();
        return;
      }
      at.ends = Date.now() + (state?.left ?? 0);
      at.final = state?.final ?? false;
      if (whatToAsk(state?.left ?? 0, at.final) !== "final") at.dismissed = false;
      setUntil(clock(new Date(at.ends).toISOString()));
    },
    [start.who],
  );
  const show = useCallback(() => {
    const at = now.current;
    const next = whatToAsk(at.ends - Date.now(), at.final);
    setAsking(next === "final" && at.dismissed ? null : next);
  }, []);
  /** Asks the server. `use` says that a person is here, so the hour begins again. */
  const talk = useCallback(
    async (use: boolean) => {
      now.current.told = Date.now();
      try {
        const answer = await fetch("/auth/still-here", { method: use ? "POST" : "GET", cache: "no-store" });
        if (answer.status !== 200 && answer.status !== 401) return;
        const state = answer.ok ? ((await answer.json()) as SessionState) : null;
        learn(state);
        if (use && state) tell({ is: "longer", ...state });
      } catch {
        // No connection. The clock of this page goes on, and the next try comes soon.
      }
      show();
    },
    [learn, show],
  );

  useEffect(() => {
    const at = now.current;
    at.ends = Date.now() + start.left;
    at.told = Date.now();
    const used = () => {
      if (Date.now() - at.told > every && whatToAsk(at.ends - Date.now(), at.final) === null) void talk(true);
    };
    const look = () => {
      // Another window or another device may have kept the session, so the server has the last word.
      if (whatToAsk(at.ends - Date.now(), at.final) && Date.now() - at.told > 15_000) void talk(false);
      else show();
    };
    const lost = () => void talk(false);
    const visible = () => {
      if (document.visibilityState === "visible" && Date.now() - at.told > every) void talk(false);
    };
    const news = new BroadcastChannel(sessionChannel);
    news.onmessage = ({ data }: MessageEvent<SessionNews>) => {
      if (data.is === "gone") window.location.replace(new URL("/sign-in?left", window.location.href));
      else if (data.is === "back") void talk(false);
      else {
        learn(data);
        show();
      }
    };
    const timer = window.setInterval(look, 5000);
    const options = { capture: true, passive: true };
    for (const kind of ["pointerdown", "keydown", "wheel"]) window.addEventListener(kind, used, options);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener(sessionLost, lost);
    return () => {
      window.clearInterval(timer);
      for (const kind of ["pointerdown", "keydown", "wheel"]) window.removeEventListener(kind, used, options);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener(sessionLost, lost);
      news.close();
    };
  }, [learn, show, start.left, talk]);

  return (
    <StillThereDialog
      asking={asking}
      until={until}
      onStay={() => {
        setAsking(null);
        void talk(true);
      }}
      onAgain={() =>
        window.open("/auth/signin?return=/signed-in", "aeris-sign-in", "popup,width=560,height=800")
      }
      onLater={() => {
        now.current.dismissed = true;
        setAsking(null);
      }}
    />
  );
}

/** Tells the other windows. */
export function tell(news: SessionNews) {
  const channel = new BroadcastChannel(sessionChannel);
  channel.postMessage(news);
  channel.close();
}
/** Stands on a page that a person reaches by signing out or by signing in again in a second window. */
export function TellOthers({ news, close }: { news: "gone" | "back"; close?: boolean }) {
  useEffect(() => {
    tell({ is: news });
    if (close) window.close();
  }, [news, close]);
  return null;
}
