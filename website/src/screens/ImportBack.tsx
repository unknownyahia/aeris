"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { text } from "@/text";
import { Button, ButtonLink, Field, Message, Panel, Saved, useSave } from "@/ui";
import type { ImportData } from "./ImportScreen";

const t = text.loaded;

/** The way back when the whole file was wrong. The reason stands next to every test of it afterwards. */
export function ImportBack({
  count,
  done,
  takeBack,
}: {
  count: number;
  done: boolean;
  takeBack: ImportData["takeBack"];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const [gone, setGone] = useState(false);
  const { send, busy, trouble, setTrouble } = useSave(takeBack);
  const reason = why === t.backOther ? other.trim() : why;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!reason || reason.length < 3) return setTrouble({ says: t.backFirst });
    if (!(await send(reason))) return;
    setGone(true);
    router.refresh();
  }
  if (gone)
    return (
      <Panel>
        <Saved
          title={t.backDone}
          actions={
            <ButtonLink kind="main" href="/parts/import">
              {t.again}
            </ButtonLink>
          }
        />
      </Panel>
    );
  if (done) return null;
  return (
    <Panel title={t.back}>
      <p className="a-soft">{t.backWhat}</p>
      {!open ? (
        <div className="a-actions s-after-lines">
          <Button onClick={() => setOpen(true)}>{t.backGo(count)}</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="s-form s-after-lines" noValidate>
          <fieldset>
            <legend className="a-label">{t.backWhy}</legend>
            <div className="s-chips">
              {[...t.backChoices, t.backOther].map((choice) => (
                <label className="s-chip" key={choice}>
                  <input
                    type="radio"
                    name="why"
                    checked={why === choice}
                    onChange={() => {
                      setWhy(choice);
                      setTrouble(null);
                    }}
                  />
                  <span>{choice}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {why === t.backOther && (
            <Field
              id="other"
              label={t.backWhy}
              maxLength={500}
              autoFocus
              value={other}
              onChange={(e) => {
                setOther(e.target.value);
                setTrouble(null);
              }}
            />
          )}
          {trouble && <Message tone="weak" title={trouble.mistakes?.[0]?.detail ?? trouble.says} />}
          <div className="a-actions">
            <Button type="submit" busy={busy}>
              {t.backGo(count)}
            </Button>
            <Button kind="quiet" onClick={() => setOpen(false)}>
              {text.actions.cancel}
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}
