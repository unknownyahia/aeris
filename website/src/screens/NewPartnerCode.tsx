"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { text } from "@/text";
import { Button, Dialog, Message, useSave } from "@/ui";
import type { SharedData } from "./SharedScreen";

const t = text.shared;

/** For a code that has come into the wrong hands. */
export function NewPartnerCode({ renew }: Pick<SharedData, "renew">) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { send, busy, trouble } = useSave(renew);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t.renew}</Button>
      <Dialog
        open={open}
        title={`${t.renew}?`}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button
              kind="main"
              busy={busy}
              onClick={async () => {
                if (!(await send())) return;
                setOpen(false);
                router.refresh();
              }}
            >
              {t.renew}
            </Button>
            <Button onClick={() => setOpen(false)}>{text.actions.cancel}</Button>
          </>
        }
      >
        <p>{t.renewWhat}</p>
        {trouble && <Message tone="weak" title={trouble.says} />}
      </Dialog>
    </>
  );
}
