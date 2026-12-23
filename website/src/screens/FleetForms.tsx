"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Fleet } from "@/api/types";
import { text } from "@/text";
import { Button, Dialog, Field, Message, useSave } from "@/ui";
import type { FleetsData } from "./FleetsScreen";

const t = text.fleets;

export function AddFleet({ add }: { add: FleetsData["add"] }) {
  const router = useRouter();
  const { send, busy, setTrouble, at, elsewhere } = useSave(add);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setTrouble({ field: "name", says: t.nameMissing });
    if (!/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(code)) return setTrouble({ field: "code", says: t.codeMissing });
    if (!(await send(code, name.trim()))) return;
    setName("");
    setCode("");
    router.refresh();
  }
  return (
    <form className="s-form" onSubmit={submit} noValidate>
      <Field
        id="name"
        label={t.name}
        maxLength={160}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={at("name")}
      />
      <Field
        id="code"
        label={t.code}
        hint={t.codeHint}
        maxLength={64}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, "-"))}
        error={at("code")}
      />
      {elsewhere("name", "code") && <Message tone="weak" title={elsewhere("name", "code")!} />}
      <Button type="submit" kind="main" large wide busy={busy}>
        {t.add}
      </Button>
    </form>
  );
}

export function RenameFleet({ fleet, rename }: { fleet: Fleet; rename: FleetsData["rename"] }) {
  const router = useRouter();
  const { send, busy, setTrouble, at, elsewhere } = useSave(rename);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(fleet.name);
  const form = `rename-${fleet.id}`;
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setTrouble({ field: "name", says: t.nameMissing });
    if (!(await send(fleet.id, name.trim()))) return;
    setOpen(false);
    router.refresh();
  }
  return (
    <>
      <button
        type="button"
        className="a-link"
        aria-label={t.renameIt(fleet.name)}
        onClick={() => {
          setName(fleet.name);
          setTrouble(null);
          setOpen(true);
        }}
      >
        {t.rename}
      </button>
      <Dialog
        open={open}
        title={t.renameIt(fleet.name)}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button type="submit" form={form} kind="main" busy={busy}>
              {text.actions.save}
            </Button>
            <Button onClick={() => setOpen(false)}>{text.actions.cancel}</Button>
          </>
        }
      >
        <form id={form} onSubmit={submit} noValidate>
          <Field
            id={`name-${fleet.id}`}
            label={t.name}
            maxLength={160}
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={at("name")}
          />
          {elsewhere("name") && <Message tone="weak" title={elsewhere("name")!} />}
        </form>
      </Dialog>
    </>
  );
}
