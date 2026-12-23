"use client";
import { useRef, useState } from "react";
import type { Result } from "@/api/result";

/**
 * Asks the server while somebody types: only after a short pause, and only the last question counts. `about` is
 * everything that the question depends on, so an answer to an older question never shows.
 */
export function useAnswer<T>(about: string) {
  const [answer, setAnswer] = useState<{ to: string; value: T } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const last = useRef("");
  function ask(question: string | null, send: () => Promise<Result<T>>) {
    clearTimeout(timer.current);
    last.current = question ?? "";
    if (question == null) return;
    timer.current = setTimeout(async () => {
      const got = await send().catch(() => null);
      if (last.current === question && got?.ok) setAnswer({ to: question, value: got.value });
    }, 350);
  }
  return { ask, value: answer?.to === about ? answer.value : null };
}
