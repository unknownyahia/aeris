"use client";
import { useRef, useState, type ReactNode } from "react";
import { text } from "@/text";
import { Button } from "./controls";
import { Dialog } from "./dialog";
import { outbox } from "./outbox";
import { useOutbox } from "./use-outbox";

const t = text.waiting;

/**
 * Signing out empties what this browser keeps. So whoever has something waiting is asked first. On a phone that several
 * people use, only what belongs to the one who leaves goes, and `keep` tells the server so.
 */
export function SignOut({ children }: { children: ReactNode }) {
  const { mine, others } = useOutbox();
  const [asking, setAsking] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const leave = async () => {
    if (others.length) await outbox().leave();
    form.current?.submit();
  };
  return (
    <>
      <form
        ref={form}
        method="post"
        action="/auth/signout"
        onSubmit={(event) => {
          event.preventDefault();
          if (mine.length) setAsking(true);
          else void leave();
        }}
      >
        {others.length > 0 && <input type="hidden" name="keep" value="others" />}
        {children}
      </form>
      <Dialog
        open={asking}
        title={t.signOut}
        onClose={() => setAsking(false)}
        actions={
          <>
            <Button kind="main" onClick={() => setAsking(false)}>
              {t.stay}
            </Button>
            <Button onClick={leave}>{t.lose}</Button>
          </>
        }
      >
        <p>{t.signOutWhat(mine.length)}</p>
      </Dialog>
    </>
  );
}
