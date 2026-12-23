"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Label } from "@/api/types";
import { text } from "@/text";
import { Button, Field, Message, Panel, Saved, useSave, type Save } from "@/ui";

const t = text.label;

/** A label that is lost is an open door for whoever finds it, until a new one takes its place. */
export function LabelLost({ replace }: { replace: Save<[reason: string], Label> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const [other, setOther] = useState("");
  const [made, setMade] = useState(false);
  const { send, busy, trouble, setTrouble } = useSave(replace);
  const reason = why === t.otherReason ? other.trim() : why;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!reason || reason.length < 3) return setTrouble({ says: t.sayWhy });
    if (!(await send(reason))) return;
    setMade(true);
    router.refresh();
  }
  if (made)
    return (
      <Panel>
        <Saved title={t.made}>{t.madeWhat}</Saved>
      </Panel>
    );
  return (
    <Panel title={t.lost}>
      <p className="a-soft">{t.lostWhat}</p>
      {!open ? (
        <div className="a-actions s-after-lines">
          <Button onClick={() => setOpen(true)}>{t.make}</Button>
        </div>
      ) : (
        <form onSubmit={submit} className="s-form s-after-lines" noValidate>
          <fieldset>
            <legend className="a-label">{t.why}</legend>
            <div className="s-chips">
              {[...t.reasons, t.otherReason].map((choice) => (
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
          {why === t.otherReason && (
            <Field
              id="other"
              label={t.why}
              maxLength={200}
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
              {t.make}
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
