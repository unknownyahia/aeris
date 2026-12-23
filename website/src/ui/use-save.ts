"use client";
import { useState } from "react";
import type { Mistake, Result } from "@/api/result";
import type { ErrorCode } from "@/api/types";
import { text } from "@/text";
import { sessionLost } from "./still-there";

/**
 * What went wrong, in words, and at which field. `why` names the values, where the backend says them. `mistakes` are for a
 * form that needs more than one sentence.
 */
export type Trouble = { code?: ErrorCode; field?: string; says: string; why?: string; mistakes?: Mistake[] };
/** Saves something. The key comes first: the same key twice creates one thing. */
export type Save<A extends unknown[], T> = (key: string, ...content: A) => Promise<Result<T>>;

/** One key for one content, until it is saved. */
export function attempts() {
  let last = { words: "", key: "" };
  return {
    keyFor(content: unknown[]) {
      const words = JSON.stringify(content, (_, value) =>
        value instanceof File ? [value.name, value.size, value.lastModified] : value,
      );
      if (last.words !== words) last = { words, key: crypto.randomUUID() };
      return last.key;
    },
    saved: () => (last = { words: "", key: "" }),
  };
}

/**
 * Sends a form once at a time and says why it did not work. When a person presses again after a lost connection, the
 * same content carries the same key, so there is one test and not two. Changed content gets a new key.
 */
export function useSave<A extends unknown[], T>(save: Save<A, T>) {
  const [tries] = useState(attempts);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);

  async function send(...content: A): Promise<{ value: T } | null> {
    setBusy(true);
    setTrouble(null);
    const answer = await save(tries.keyFor(content), ...content).catch((): Result<T> => ({
      ok: false,
      code: "UNEXPECTED",
    }));
    setBusy(false);
    if (answer.ok) {
      tries.saved();
      return { value: answer.value };
    }
    if (answer.code === "SIGN_IN_REQUIRED") window.dispatchEvent(new Event(sessionLost));
    const { code, field, mistakes } = answer;
    const [first] = mistakes ?? [];
    const why = first && text.because(first.code, first.detail);
    setTrouble({ code, field, says: text.errors[code], why, mistakes });
    return null;
  }
  /** What to show at a field, and what to show below the form because it belongs to no field of it. */
  const at = (field: string) => (trouble?.field === field ? trouble.says : undefined);
  const elsewhere = (...fields: string[]) =>
    trouble && !(trouble.field && fields.includes(trouble.field)) ? trouble.says : undefined;
  return { send, busy, trouble, setTrouble, at, elsewhere };
}
