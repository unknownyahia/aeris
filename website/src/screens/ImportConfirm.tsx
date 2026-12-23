"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { text } from "@/text";
import { Button, ButtonLink, Message, Panel, Saved, useSave } from "@/ui";
import type { ImportData } from "./ImportScreen";

const t = text.loaded;
/** From here on it takes so long that people begin to wonder. */
const many = 1000;

/** The one step that saves something. It stays on the page afterwards and says what to do next. */
export function ImportConfirm({
  count,
  batteries,
  preview,
  confirm,
}: {
  count: number;
  batteries: number;
  preview: boolean;
  confirm: ImportData["confirm"];
}) {
  const router = useRouter();
  const [added, setAdded] = useState<number | null>(null);
  const { send, busy, trouble } = useSave(confirm);
  async function add() {
    const answer = await send();
    if (!answer) return;
    setAdded(answer.value.added);
    router.refresh();
  }
  if (added != null)
    return (
      <Panel>
        <Saved
          title={t.added(added)}
          actions={
            <>
              <ButtonLink kind="main" href="/">
                {t.toQueue}
              </ButtonLink>
              <ButtonLink href="/parts">{t.toBatteries}</ButtonLink>
            </>
          }
        >
          {t.addedWhat}
        </Saved>
      </Panel>
    );
  if (!preview) return null;
  return (
    <Panel dark title={t.ready}>
      <p className="a-note" style={{ marginBottom: "20px" }}>
        {count === 0 ? t.nothing : t.readyWhat(batteries)}
        {count >= many && ` ${t.slow}`}
      </p>
      <div style={{ display: "grid", gap: "10px" }}>
        {trouble && <Message tone="weak" title={trouble.mistakes?.[0]?.detail ?? trouble.says} />}
        <Button kind="field" large wide busy={busy} disabled={count === 0} onClick={add}>
          {t.add(count)}
        </Button>
        <ButtonLink kind="field-plain" wide href="/parts/import">
          {text.actions.cancel}
        </ButtonLink>
      </div>
    </Panel>
  );
}
