"use client";
import { useEffect, useRef, useState } from "react";
import { text } from "@/text";
import { outbox, type Parcel } from "./outbox";
import { sessionLost } from "./still-there";
import type { Trouble } from "./use-save";
import type { TypedForm } from "./use-typed";

/**
 * For the forms that a technician fills in at the battery. Works like `useSave`, and keeps going without a signal: `waits`
 * says that it did not go out yet, and `send` gives the answer as soon as there is one.
 */
export function useSend<T>(organisation: string) {
  const [busy, setBusy] = useState(false);
  const [waits, setWaits] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const leave = useRef(() => {});
  // Whoever goes on to another page is told there what became of it.
  useEffect(() => () => leave.current(), []);

  /** `form` rests while the outbox has what stood in it, and goes on when AERIS says no. */
  async function send(parcel: Parcel, form?: TypedForm): Promise<{ value: T } | null> {
    setBusy(true);
    setTrouble(null);
    form?.rest();
    const way = outbox().give(parcel, organisation, () => setWaits(true));
    leave.current = way.leave;
    const answer = await way.answer;
    setBusy(false);
    setWaits(false);
    if (answer.ok) return { value: answer.value as T };
    form?.goOn();
    if (answer.code === "SIGN_IN_REQUIRED") window.dispatchEvent(new Event(sessionLost));
    const { code, field, mistakes } = answer;
    setTrouble({ code, field, says: text.errors[code], mistakes });
    return null;
  }
  return { send, busy, waits, trouble, setTrouble };
}

/**
 * The time of this moment. A phone that has lost its clock would date a test wrongly, so when it differs by more than a
 * minute from the server that has just made this page, the server is right.
 */
export function useClock(now: string) {
  const [wrong] = useState(() => {
    const difference = Date.parse(now) - (typeof window === "undefined" ? Date.parse(now) : Date.now());
    return Math.abs(difference) > 60_000 ? difference : 0;
  });
  return () => new Date(Date.now() + wrong).toISOString();
}
