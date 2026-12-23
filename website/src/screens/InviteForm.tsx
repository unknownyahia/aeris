"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Invitation, Role } from "@/api/types";
import { text } from "@/text";
import { Button, CopyButton, Field, Message, SelectField, useSave } from "@/ui";
import type { PeopleData } from "./PeopleScreen";

const t = text.people;
const roles: Role[] = ["TECHNICIAN", "FLEET_MANAGER", "ASSESSOR", "AUDITOR", "OWNER"];

export function InviteForm({ invite }: { invite: PeopleData["invite"] }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("TECHNICIAN");
  const { send, busy, setTrouble, at, elsewhere } = useSave(invite);
  const [link, setLink] = useState<string | null>(null);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLink(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setTrouble({ field: "email", says: t.emailMissing });
    const saved = await send(email.trim(), role);
    if (!saved) return;
    setLink(saved.value.link ?? null);
    setEmail("");
    router.refresh();
  }
  return (
    <form className="s-form" onSubmit={submit} noValidate>
      <Field
        id="email"
        type="email"
        autoComplete="off"
        label={t.email}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={at("email")}
      />
      <SelectField
        id="role"
        label={t.role}
        value={role}
        onChange={(e) => setRole(e.target.value as Role)}
        options={roles.map((r) => ({ value: r, label: text.roles[r].name }))}
      />
      {elsewhere("email") && <Message tone="weak" title={elsewhere("email")!} />}
      <Button type="submit" kind="main" large wide busy={busy}>
        {t.makeLink}
      </Button>
      {link ? (
        <Message
          tone="good"
          title={t.linkReady}
          action={
            <div style={{ marginTop: "12px" }}>
              <CopyButton key={link} value={link}>
                {t.copyLink}
              </CopyButton>
            </div>
          }
        >
          <span style={{ overflowWrap: "anywhere", userSelect: "all" }}>{link}</span>
        </Message>
      ) : (
        <p className="a-note">{t.linkHint}</p>
      )}
    </form>
  );
}
export function Withdraw({
  withdraw,
  invitation,
}: {
  withdraw: PeopleData["withdraw"];
  invitation: Invitation;
}) {
  const router = useRouter();
  const { send, busy, trouble } = useSave(withdraw);
  return (
    <>
      <button
        type="button"
        className="a-link"
        aria-label={`${t.withdraw}: ${invitation.email}`}
        disabled={busy}
        onClick={async () => {
          if (await send(invitation.id)) router.refresh();
        }}
      >
        {t.withdraw}
      </button>
      {trouble && <Message tone="weak" title={trouble.says} />}
    </>
  );
}
