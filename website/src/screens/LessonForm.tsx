"use client";
import { useState } from "react";
import { text } from "@/text";
import { Button, ButtonLink, Message, Saved, TextArea, useSave } from "@/ui";
import type { LessonData } from "./LessonScreen";

const t = text.lesson;

export function LessonForm({ save }: { save: LessonData["save"] }) {
  const [cause, setCause] = useState("");
  const [change, setChange] = useState("");
  const [saved, setSaved] = useState(false);
  const { send, busy, setTrouble, at, elsewhere } = useSave(save);
  function wrong(field: string, says: string) {
    setTrouble({ field, says });
    document.getElementById(field)?.focus();
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (cause.trim().length < 3) return wrong("cause", t.causeMissing);
    if (change.trim().length < 3) return wrong("change", t.changeMissing);
    if (await send({ cause: cause.trim(), change: change.trim() })) setSaved(true);
  }
  if (saved)
    return (
      <Saved
        title={t.saved}
        actions={
          <ButtonLink kind="main" href="/">
            {text.decide.toQueue}
          </ButtonLink>
        }
      >
        {t.savedWhat}
      </Saved>
    );
  return (
    <form onSubmit={submit} className="s-form s-first" noValidate>
      <TextArea
        id="cause"
        label={t.cause}
        hint={t.causeHint}
        maxLength={2000}
        value={cause}
        error={at("cause")}
        onChange={(e) => {
          setCause(e.target.value);
          setTrouble(null);
        }}
      />
      <TextArea
        id="change"
        label={t.change}
        hint={t.changeHint}
        maxLength={2000}
        value={change}
        error={at("change")}
        onChange={(e) => {
          setChange(e.target.value);
          setTrouble(null);
        }}
      />
      {elsewhere("cause", "change") && <Message tone="weak" title={elsewhere("cause", "change")!} />}
      <div className="a-actions">
        <Button type="submit" kind="main" large busy={busy}>
          {t.save}
        </Button>
      </div>
    </form>
  );
}
