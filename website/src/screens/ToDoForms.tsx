"use client";
import { useState } from "react";
import type { Solver, WorkItem } from "@/api/types";
import { text } from "@/text";
import { Button, ButtonLink, Message, SelectField, TextArea, useSave } from "@/ui";
import type { ToDoData } from "./ToDoScreen";

const t = text.toDo;

/** Gives a to-do to somebody who may solve it, or to nobody in particular. */
export function GiveForm({
  item,
  solvers,
  change,
}: {
  item: WorkItem;
  solvers: Solver[];
  change: ToDoData["change"];
}) {
  const [person, setPerson] = useState(item.assignedTo?.id ?? "");
  const [given, setGiven] = useState<string | null>(null);
  const { send, busy, trouble } = useSave(change);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setGiven(null);
    const answer = await send({ assignedTo: person || null });
    if (answer) setGiven(answer.value.assignedTo ? t.given(answer.value.assignedTo.name) : t.free);
  }
  return (
    <form onSubmit={submit} className="s-form" noValidate>
      <SelectField
        id="person"
        label={t.whoLabel}
        hint={t.whoHint}
        value={person}
        onChange={(e) => {
          setPerson(e.target.value);
          setGiven(null);
        }}
        options={[
          { value: "", label: t.nobody },
          ...solvers.map((s) => ({
            value: s.person.id,
            label: text.listed(s.person.name, text.roles[s.role].name.toLowerCase()),
          })),
        ]}
      />
      {trouble && <Message tone="weak" title={trouble.says} />}
      {given && (
        <Message
          tone="good"
          title={given}
          action={
            <p style={{ marginTop: "var(--space-3)" }}>
              <ButtonLink href="/">{t.toQueue}</ButtonLink>
            </p>
          }
        />
      )}
      <div className="a-actions">
        <Button type="submit" kind="main" busy={busy}>
          {t.give}
        </Button>
      </div>
    </form>
  );
}

/** With a reason, because somebody will ask later why nobody did anything. */
export function PutAsideForm({ change }: { change: ToDoData["change"] }) {
  const [reason, setReason] = useState("");
  const [done, setDone] = useState(false);
  const { send, busy, setTrouble, at, elsewhere } = useSave(change);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (reason.trim().length < 3) return setTrouble({ field: "dismissReason", says: t.whyMissing });
    if (await send({ dismissReason: reason.trim() })) setDone(true);
  }
  if (done)
    return (
      <Message
        tone="good"
        title={t.wasPutAside}
        action={
          <p style={{ marginTop: "var(--space-3)" }}>
            <ButtonLink href="/">{t.toQueue}</ButtonLink>
          </p>
        }
      >
        {t.wasPutAsideWhy(reason.trim())}
      </Message>
    );
  return (
    <form onSubmit={submit} className="s-form" noValidate>
      <p className="a-soft">{t.asideWhat}</p>
      <TextArea
        id="dismissReason"
        label={t.why}
        rows={2}
        maxLength={500}
        value={reason}
        error={at("dismissReason")}
        onChange={(e) => {
          setReason(e.target.value);
          setTrouble(null);
        }}
      />
      {elsewhere("dismissReason") && <Message tone="weak" title={elsewhere("dismissReason")!} />}
      <div className="a-actions">
        <Button type="submit" busy={busy}>
          {t.putAside}
        </Button>
      </div>
    </form>
  );
}
