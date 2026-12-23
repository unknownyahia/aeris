"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { text } from "@/text";
import { Button, Field, Message, useSave } from "@/ui";
import type { ProtocolsData } from "./ProtocolsScreen";

const t = text.protocols;

export function SignProtocol({
  id,
  today,
  activate,
}: {
  id: string;
  today: string;
  activate: ProtocolsData["activate"];
}) {
  const router = useRouter();
  const { send, busy, setTrouble, at, elsewhere } = useSave(activate);
  const [who, setWho] = useState("");
  const [day, setDay] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (who.trim().length < 3) return setTrouble({ field: "reviewedBy", says: t.whoMissing });
    if (!day) return setTrouble({ field: "reviewedOn", says: t.whenMissing });
    if (await send(id, who.trim(), day)) router.refresh();
  }
  return (
    <form className="s-form" onSubmit={submit} noValidate>
      <p>{t.signWhat}</p>
      <Field
        id="reviewedBy"
        label={t.who}
        maxLength={160}
        value={who}
        onChange={(e) => setWho(e.target.value)}
        error={at("reviewedBy")}
      />
      <Field
        id="reviewedOn"
        type="date"
        max={today}
        label={t.when}
        value={day}
        onChange={(e) => setDay(e.target.value)}
        error={at("reviewedOn")}
      />
      {elsewhere("reviewedBy", "reviewedOn") && (
        <Message tone="weak" title={elsewhere("reviewedBy", "reviewedOn")!} />
      )}
      <Button type="submit" kind="main" large wide busy={busy}>
        {t.use}
      </Button>
    </form>
  );
}
