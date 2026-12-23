"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Organisation } from "@/api/types";
import { text } from "@/text";
import { Button, Field, Message, SelectField, useSave } from "@/ui";
import type { JoinData } from "./JoinScreen";
import type { OrganisationData } from "./OrganisationScreen";

const t = text.organisation;
const j = text.join;

export function OrganisationName({ name, rename }: { name: string; rename: OrganisationData["rename"] }) {
  const router = useRouter();
  const { send, busy, setTrouble, at, elsewhere } = useSave(rename);
  const [typed, setTyped] = useState(name);
  const [saved, setSaved] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!typed.trim()) return setTrouble({ field: "name", says: j.nameMissing });
    if (!(await send(typed.trim()))) return;
    setSaved(true);
    router.refresh();
  }
  return (
    <form className="s-form s-rename" onSubmit={submit} noValidate>
      <Field
        id="name"
        label={t.name}
        maxLength={160}
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          setSaved(false);
        }}
        error={at("name")}
      />
      <Button type="submit" busy={busy} disabled={typed.trim() === name && !saved}>
        {saved ? t.saved : t.save}
      </Button>
      {elsewhere("name") && <Message tone="weak" title={elsewhere("name")!} />}
    </form>
  );
}

/** The names of the countries come from the server: browsers know slightly different ones. */
export function CreateOrganisation({
  create,
  countries,
}: {
  create: JoinData["create"];
  countries: { value: string; label: string }[];
}) {
  const { send, busy, setTrouble, at, elsewhere } = useSave(create);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Organisation["kind"]>("OPERATOR");
  const [country, setCountry] = useState("QA");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setTrouble({ field: "name", says: j.nameMissing });
    // The whole website changes with the organisation, so it is loaded again.
    if (await send(name.trim(), kind, country)) window.location.replace(new URL("/", window.location.href));
  }
  return (
    <form className="s-form" onSubmit={submit} noValidate>
      <Field
        id="name"
        label={t.name}
        hint={j.nameHint}
        autoComplete="organization"
        maxLength={160}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={at("name")}
      />
      <div className="a-two">
        <SelectField
          id="kind"
          label={t.kind}
          value={kind}
          onChange={(e) => setKind(e.target.value as Organisation["kind"])}
          options={Object.entries(t.kinds).map(([value, label]) => ({ value, label }))}
        />
        <SelectField
          id="country"
          label={t.country}
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          options={countries}
          error={at("country")}
        />
      </div>
      {elsewhere("name", "country") && <Message tone="weak" title={elsewhere("name", "country")!} />}
      <Button type="submit" kind="main" large wide busy={busy}>
        {j.createIt}
      </Button>
    </form>
  );
}

/** Takes the link that somebody sent, and opens only the part that belongs to this website. */
export function OpenInvitation() {
  const router = useRouter();
  const [link, setLink] = useState("");
  const [problem, setProblem] = useState<string>();
  function submit(event: React.FormEvent) {
    event.preventDefault();
    const secret = link.trim().match(/(?:^|\/join\/)([\w-]{40,64})\/?$/)?.[1];
    if (!secret) return setProblem(j.linkMissing);
    router.push(`/join/${secret}`);
  }
  return (
    <form className="s-form" onSubmit={submit} noValidate>
      <Field
        id="link"
        label={j.link}
        hint={j.linkHint}
        autoComplete="off"
        spellCheck={false}
        value={link}
        onChange={(e) => {
          setLink(e.target.value);
          setProblem(undefined);
        }}
        error={problem}
      />
      <Button type="submit" large wide>
        {j.toInvitation}
      </Button>
    </form>
  );
}

export function AcceptInvitation({ accept }: { accept: JoinData["accept"] }) {
  const { send, busy, trouble } = useSave(accept);
  return (
    <div className="s-form">
      {trouble && <Message tone="weak" title={trouble.says} />}
      <Button
        kind="main"
        large
        wide
        busy={busy}
        onClick={async () => {
          if (await send()) window.location.replace(new URL("/", window.location.href));
        }}
      >
        {j.accept}
      </Button>
    </div>
  );
}
