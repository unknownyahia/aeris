"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import type { AccessGrant, OrganisationShort } from "@/api/types";
import { text } from "@/text";
import {
  Button,
  ButtonLink,
  Choice,
  Columns,
  Dialog,
  Field,
  Line,
  Message,
  Panel,
  Saved,
  TextArea,
  useSave,
} from "@/ui";
import type { ShareData } from "./ShareScreen";
import { days, grant, rightDay, transfer, untilWhen, type Way } from "./share-facts";
import type { Wrong } from "./number-facts";

const t = text.shareIt;
const ways = Object.keys(t.ways) as Way[];
const somebodyNew = "new";

export function ShareForm({
  today,
  part,
  partners,
  find,
  give,
  move,
  beside,
}: Pick<ShareData, "find" | "give" | "move"> & {
  today: string;
  part: { id: string; code: string; installed: boolean };
  partners: OrganisationShort[];
  /** Who sees the battery now. After a sale that is no longer ours to say. */
  beside: ReactNode;
}) {
  const router = useRouter();
  /** Partners of before, and the one that somebody has just found with its code. */
  const [found, setFound] = useState<OrganisationShort | null>(null);
  const [who, setWho] = useState<string | null>(partners.length ? null : somebodyNew);
  const [code, setCode] = useState("");
  const [way, setWay] = useState<Way>("look");
  const [until, setUntil] = useState(days(today).usual);
  const [purpose, setPurpose] = useState("");
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [asking, setAsking] = useState(false);
  const [sold, setSold] = useState<string | null>(null);
  const finding = useSave(find);
  const giving = useSave(give);
  const moving = useSave(move);
  const known = [...partners.filter((p) => p.id !== found?.id), ...(found ? [found] : [])];
  const partner = who === somebodyNew ? null : (known.find((p) => p.id === who) ?? null);
  const shares = way === "look" || way === "test";
  const say = (field: string, says: string) => {
    setWrong({ field, says });
    document.getElementById(field)?.focus();
  };
  const at = (field: string) => (wrong?.field === field ? wrong.says : undefined);
  const clear = () => {
    setWrong(null);
    giving.setTrouble(null);
    moving.setTrouble(null);
  };

  async function look() {
    clear();
    if (code.replace(/[^\p{L}\p{N}]/gu, "").length < 10) return say("code", t.codeMissing);
    const answer = await finding.send(code.trim());
    if (!answer) return say("code", t.codeWrong);
    setFound(answer.value);
    setWho(answer.value.id);
    setCode("");
  }
  async function save() {
    if (!partner) return;
    if (shares) {
      if (!(await giving.send(grant(part.id, partner.id, way, until, purpose)))) return;
      setPurpose("");
      setWho(null);
    } else {
      const done = await moving.send(transfer(partner.id, way, purpose));
      setAsking(false);
      if (!done) return;
      if (way === "sell") return setSold(partner.name);
      setPurpose("");
      setWho(null);
      setWay("look");
    }
    router.refresh();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    clear();
    if (!partner) return who === somebodyNew && code ? look() : say(who ? "code" : "who", t.whoMissing);
    if (way === "sell" && part.installed) return say("way", t.installed);
    if (shares && !rightDay(until, today)) return say("until", t.untilWrong);
    if (purpose.trim().length < 3) return say("purpose", t.purposeMissing);
    if (way === "sell") return setAsking(true);
    await save();
  }

  if (sold)
    return (
      <Columns main={0}>
        <Panel>
          <Saved
            title={t.sold(part.code, sold)}
            actions={
              <ButtonLink kind="main" href="/parts">
                {t.toParts}
              </ButtonLink>
            }
          >
            {t.soldWhat}
          </Saved>
        </Panel>
      </Columns>
    );
  const trouble = giving.trouble ?? moving.trouble;
  return (
    <Columns main={1.6}>
      <Panel>
        <form className="s-form s-first" onSubmit={submit} noValidate>
          <div id="who" tabIndex={-1}>
            <Choice
              legend={t.who}
              name="partner"
              value={who}
              onChoose={(value) => {
                setWho(value);
                clear();
              }}
              options={[
                ...known.map((p) => ({
                  value: p.id,
                  label: p.name,
                  about: p.id === found?.id ? "" : t.known,
                })),
                { value: somebodyNew, label: t.byCode, about: t.byCodeWhat },
              ]}
            />
            {at("who") && <p className="a-hint a-hint-bad">{at("who")}</p>}
          </div>
          {who === somebodyNew && (
            <div className="s-with-button">
              <Field
                id="code"
                label={t.code}
                hint={t.codeHint}
                placeholder="7K3M9-QX2TB"
                maxLength={40}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  clear();
                }}
                error={at("code")}
              />
              <Button onClick={look} busy={finding.busy}>
                {t.findIt}
              </Button>
            </div>
          )}
          <div id="way" tabIndex={-1}>
            <Choice
              legend={t.what}
              name="way"
              value={way}
              onChoose={(value) => {
                setWay(value as Way);
                clear();
              }}
              options={ways.map((w) => ({ value: w, label: t.ways[w][0], about: t.ways[w][1] }))}
            />
            {at("way") && <p className="a-hint a-hint-bad">{at("way")}</p>}
          </div>
          {shares && (
            <div className="s-class">
              <Field
                id="until"
                type="date"
                label={t.until}
                hint={t.untilHint}
                min={days(today).first}
                max={days(today).last}
                value={until}
                onChange={(e) => {
                  setUntil(e.target.value);
                  clear();
                }}
                error={at("until")}
              />
            </div>
          )}
          <TextArea
            id="purpose"
            label={t.purpose}
            hint={t.purposeHint}
            maxLength={500}
            rows={2}
            value={purpose}
            onChange={(e) => {
              setPurpose(e.target.value);
              clear();
            }}
            error={at("purpose")}
          />
          {trouble && <Message tone="weak" title={trouble.says} />}
          <div className="a-actions">
            <Button type="submit" kind="main" large busy={giving.busy || (moving.busy && !asking)}>
              {t.save[way](partner?.name ?? t.nobody)}
            </Button>
          </div>
          <Dialog
            open={asking}
            title={t.sellAsk(part.code, partner?.name ?? "")}
            onClose={() => setAsking(false)}
            actions={
              <>
                <Button kind="main" onClick={save} busy={moving.busy}>
                  {t.sellYes}
                </Button>
                <Button onClick={() => setAsking(false)}>{text.actions.cancel}</Button>
              </>
            }
          >
            <p>{t.sellWhat(partner?.name ?? "")}</p>
          </Dialog>
        </form>
      </Panel>
      {beside}
    </Columns>
  );
}

/** Who sees the battery today, each with the way to end it. */
export function SharedNow({
  now,
  grants,
  holder,
  ownerId,
  move,
  end,
}: Pick<ShareData, "now" | "move" | "end"> & {
  grants: AccessGrant[];
  holder: OrganisationShort | null;
  ownerId: string;
}) {
  const router = useRouter();
  const moving = useSave(move);
  if (!grants.length && !holder)
    return (
      <ul className="a-lines">
        <Line icon="seal" title={t.onlyYou}>
          {t.onlyYouWhat}
        </Line>
      </ul>
    );
  return (
    <ul className="s-shared">
      {holder && (
        <li>
          <div>
            <strong>{t.holds(holder.name)}</strong>
            {moving.trouble && <p className="a-hint a-hint-bad">{moving.trouble.says}</p>}
          </div>
          <Button
            busy={moving.busy}
            onClick={async () => {
              if (await moving.send({ newHolderId: ownerId, reason: t.backWhy })) router.refresh();
            }}
          >
            {t.takeBack}
          </Button>
        </li>
      )}
      {grants.map((g) => (
        <li key={g.id}>
          <div>
            <strong>{g.partner.name}</strong>
            <p className="a-note">{untilWhen(g, now)}</p>
            <p className="a-note">{g.purpose}</p>
          </div>
          <EndGrant grant={g} end={end} />
        </li>
      ))}
    </ul>
  );
}

export function EndGrant({ grant: g, end }: Pick<ShareData, "end"> & { grant: AccessGrant }) {
  const router = useRouter();
  const { send, busy, trouble } = useSave(end);
  return (
    <>
      <Button
        kind="quiet"
        busy={busy}
        aria-label={t.withdrawIt(g.partner.name)}
        onClick={async () => {
          if (await send(g.id)) router.refresh();
        }}
      >
        {t.withdraw}
      </Button>
      {trouble && <p className="a-hint a-hint-bad">{trouble.says}</p>}
    </>
  );
}
