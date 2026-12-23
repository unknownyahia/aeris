"use client";
import { useEffect, useRef, useState } from "react";
import { shelf } from "./keep";

/** After a week, nobody goes on with a form. The files that came with it are gone by then too. */
const longest = 6 * 86_400_000;
type Kept<T> = { at: number; value: T };
export type TypedForm = { rest: () => void; goOn: () => void };

/**
 * Keeps what somebody has typed in this browser until it is saved, so a locked phone or a closed browser costs nothing.
 * `name` says whose form it is and what it is about. `bring` puts back what was typed before. `since` says when that was.
 */
export function useTyped<T>(name: string, value: T, empty: boolean, bring: (before: T) => void) {
  const [since, setSince] = useState<number | null>(null);
  const looked = useRef(false);
  const newest = useRef({ value, empty });
  const kept = JSON.stringify(value, (_, part) => (part instanceof File ? part.name : part));

  useEffect(() => {
    let gone = false;
    void shelf("typed")
      .get(name)
      .then((found) => {
        const before = found as Kept<T> | undefined;
        if (gone) return;
        looked.current = true;
        if (!before) return;
        if (Date.now() - before.at > longest) return shelf("typed").remove(name);
        // Whoever was faster than this browser has typed something new already.
        if (!newest.current.empty) return;
        setSince(before.at);
        bring(before.value);
      });
    return () => {
      gone = true;
    };
    // Only once, when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);

  const keep = () => {
    if (!looked.current) return; // the outbox has it by now
    const now = newest.current;
    void (now.empty
      ? shelf("typed").remove(name)
      : shelf("typed").put(name, { at: Date.now(), value: now.value }));
  };
  useEffect(() => {
    newest.current = { value, empty };
    if (!looked.current) return;
    const soon = setTimeout(keep, 300);
    // A phone that is locked does not wait for anything.
    addEventListener("pagehide", keep);
    return () => {
      clearTimeout(soon);
      removeEventListener("pagehide", keep);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept, empty, name]);

  return {
    ...{ name, value, since },
    /** It is on its way, and the outbox keeps it (`src/ui/outbox.ts`). */
    rest() {
      looked.current = false;
    },
    /** AERIS has said no, so somebody goes on with this form. */
    goOn() {
      looked.current = true;
      keep();
    },
    /** Somebody begins again with an empty form. */
    fresh: () => setSince(null),
  };
}
