"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Route } from "@/api/types";
import { text } from "@/text";
import { Button, Message, SelectField, TextArea, useSave } from "@/ui";
import type { DecisionData } from "./DecisionScreen";

const t = text.decision;
const routes = Object.keys(text.routes) as Route[];

/** Opens only when somebody wants to say something, so nobody feels asked to agree or disagree. */
export function OpinionForm({ route, write }: { route: Route; write: DecisionData["write"] }) {
  const [open, setOpen] = useState(false);
  const [opinion, setOpinion] = useState("");
  const [instead, setInstead] = useState("");
  const { send, busy, setTrouble, at, elsewhere } = useSave(write);
  const router = useRouter();
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (opinion.trim().length < 3) {
      setTrouble({ field: "opinion", says: t.viewMissing });
      return document.getElementById("opinion")?.focus();
    }
    if (!(await send({ opinion: opinion.trim(), route: (instead || null) as Route | null }))) return;
    setOpen(false);
    setOpinion("");
    setInstead("");
    router.refresh();
  }
  if (!open)
    return (
      <p style={{ marginTop: "var(--space-4)" }}>
        <Button onClick={() => setOpen(true)}>{t.writeMine}</Button>
      </p>
    );
  return (
    <form onSubmit={submit} className="s-form" noValidate>
      <TextArea
        id="opinion"
        label={t.view}
        autoFocus
        maxLength={2000}
        value={opinion}
        error={at("opinion")}
        onChange={(e) => {
          setOpinion(e.target.value);
          setTrouble(null);
        }}
      />
      <SelectField
        id="route"
        label={t.instead}
        value={instead}
        onChange={(e) => setInstead(e.target.value)}
        options={[
          { value: "", label: t.noRoute },
          ...routes.filter((id) => id !== route).map((id) => ({ value: id, label: text.routes[id].name })),
        ]}
      />
      {elsewhere("opinion") && <Message tone="weak" title={elsewhere("opinion")!} />}
      <div className="a-actions">
        <Button type="submit" kind="main" busy={busy}>
          {t.write}
        </Button>
        <Button kind="quiet" onClick={() => setOpen(false)}>
          {text.actions.cancel}
        </Button>
      </div>
    </form>
  );
}
