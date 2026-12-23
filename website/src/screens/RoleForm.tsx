"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Fleet, Member, Role } from "@/api/types";
import { text } from "@/text";
import { Button, Choice, Dialog, Message, useSave } from "@/ui";
import type { PersonData } from "./PersonScreen";

const t = text.person;
const roles = Object.keys(text.roles) as Role[];

export function RoleForm({
  member,
  fleets,
  save,
}: {
  member: Member;
  fleets: Fleet[];
  save: PersonData["save"];
}) {
  const router = useRouter();
  const { send, busy, setTrouble, at, elsewhere } = useSave(save);
  const [role, setRole] = useState(member.role);
  const [some, setSome] = useState(member.fleets.length > 0);
  const [chosen, setChosen] = useState(member.fleets);
  const [saved, setSaved] = useState(false);
  const changed = () => {
    setSaved(false);
    setTrouble(null);
  };
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const limited = some && role !== "OWNER";
    if (limited && !chosen.length) return setTrouble({ field: "fleets", says: t.chooseOne });
    const answer = await send(role, limited ? chosen : []);
    if (!answer) return;
    setSaved(true);
    // A new role is a new entry with a new address.
    if (answer.value.id !== member.id)
      router.replace(`/settings/people/${answer.value.id}`, { scroll: false });
    else router.refresh();
  }
  return (
    <form onSubmit={submit} noValidate style={{ display: "grid", gap: "var(--space-6)" }}>
      <Choice
        legend={t.role}
        name="role"
        value={role}
        onChoose={(value) => {
          setRole(value as Role);
          changed();
        }}
        options={roles.map((r) => ({ value: r, label: text.roles[r].name, about: text.roles[r].may }))}
      />
      {role === "OWNER" ? (
        <p className="a-note">{t.ownerAll}</p>
      ) : (
        <div>
          <Choice
            legend={t.fleets}
            name="fleets"
            value={some ? "some" : "all"}
            onChoose={(value) => {
              setSome(value === "some");
              changed();
            }}
            options={[
              { value: "all", label: t.allFleets, about: t.allWhat },
              { value: "some", label: t.someFleets, about: t.someWhat },
            ]}
          />
          {some && (
            <ul className="s-checks">
              {fleets.map((f) => (
                <li key={f.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={chosen.includes(f.id)}
                      onChange={(e) => {
                        setChosen(e.target.checked ? [...chosen, f.id] : chosen.filter((id) => id !== f.id));
                        changed();
                      }}
                    />
                    <span>{f.name}</span>
                    <span className="a-note">{t.drones(f.drones)}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {at("fleets") && (
            <p className="a-hint a-hint-bad" role="alert">
              {at("fleets")}
            </p>
          )}
        </div>
      )}
      {elsewhere("fleets") && <Message tone="weak" title={elsewhere("fleets")!} />}
      {saved && <Message tone="good" title={t.saved} />}
      <div>
        <Button type="submit" kind="main" large busy={busy}>
          {text.actions.save}
        </Button>
      </div>
    </form>
  );
}

export function EndAccess({ name, end }: { name: string; end: PersonData["end"] }) {
  const router = useRouter();
  const { send, busy, trouble } = useSave(end);
  const [open, setOpen] = useState(false);
  return (
    <>
      <p style={{ marginBlock: "var(--space-3) var(--space-4)" }}>{t.endWhat(name)}</p>
      <Button onClick={() => setOpen(true)}>{t.end}</Button>
      <Dialog
        open={open}
        title={t.endAsk(name)}
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button
              kind="main"
              busy={busy}
              onClick={async () => {
                if (await send()) router.replace("/settings/people");
              }}
            >
              {t.endYes}
            </Button>
            <Button onClick={() => setOpen(false)}>{text.actions.cancel}</Button>
          </>
        }
      >
        <p>{t.endWhat(name)}</p>
        {trouble && <Message tone="weak" title={trouble.says} />}
      </Dialog>
    </>
  );
}
