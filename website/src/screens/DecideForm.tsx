"use client";
import { useState } from "react";
import type { Decision, OtherRoute, Route } from "@/api/types";
import { text } from "@/text";
import { Button, ButtonLink, Choice, Field, Message, Saved, TextArea, useSave } from "@/ui";
import { longDay } from "@/ui/format";
import type { DecideData } from "./DecideScreen";
import { askedOn } from "./decision-facts";

const t = text.decide;
const routes = Object.keys(text.routes) as Route[];

export function DecideForm({
  save,
  assessmentId,
}: {
  save: DecideData["save"];
  assessmentId: string | null;
}) {
  const [route, setRoute] = useState<Route | null>(null);
  const [reason, setReason] = useState("");
  const [others, setOthers] = useState<Partial<Record<Route, string>>>({});
  const [nothingElse, setNothingElse] = useState(false);
  const { send, busy, trouble, setTrouble, at, elsewhere } = useSave(save);
  const [saved, setSaved] = useState<Decision | null>(null);
  /** What somebody chose later cannot stand among the others any more. */
  const named = routes.filter((id) => id !== route && others[id] !== undefined);

  function wrong(field: string, says: string) {
    setTrouble({ field, says });
    document.getElementById(field)?.focus();
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!route) return setTrouble({ field: "route", says: t.chooseFirst });
    if (reason.trim().length < 3) return wrong("reason", t.whyMissing);
    if (!named.length && !nothingElse) return setTrouble({ field: "others", says: t.othersMissing });
    const empty = named.find((id) => (others[id] ?? "").trim().length < 3);
    if (empty) return wrong(`not-${empty}`, t.whyNotMissing);
    const answer = await send({
      route,
      reason: reason.trim(),
      assessmentId,
      others: named.map((id): OtherRoute => ({ route: id, whyNot: others[id]!.trim() })),
    });
    if (answer) setSaved(answer.value);
  }

  if (saved)
    return (
      <Saved
        title={text.decisions[saved.route](saved.part.code)}
        actions={
          <>
            <ButtonLink kind="main" href="/">
              {t.toQueue}
            </ButtonLink>
            <ButtonLink href={`/decisions/${saved.id}`}>{t.seeIt}</ButtonLink>
          </>
        }
      >
        {t.savedWith} {text.quoted(saved.reason)} {t.asksOn(longDay(askedOn(saved.decidedAt)))}
      </Saved>
    );
  const fields = ["route", "reason", "others", ...routes.map((id) => `not-${id}`)];
  return (
    <form onSubmit={submit} className="s-form" noValidate>
      <div>
        <Choice
          legend={t.yours}
          name="route"
          value={route}
          onChoose={(value) => {
            setRoute(value as Route);
            setTrouble(null);
          }}
          options={routes.map((id) => ({
            value: id,
            label: text.routes[id].ask,
            about: text.routes[id].about,
          }))}
        />
        {at("route") && (
          <p className="a-hint a-hint-bad" role="alert">
            {at("route")}
          </p>
        )}
      </div>
      <TextArea
        id="reason"
        label={t.why}
        hint={t.whyHint}
        error={at("reason")}
        maxLength={4000}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          if (trouble?.field === "reason") setTrouble(null);
        }}
      />
      <fieldset className="s-others" aria-describedby="others-note">
        <legend className="a-label">{t.others}</legend>
        <div className="s-chips">
          {routes
            .filter((id) => id !== route)
            .map((id) => (
              <label key={id} className="s-chip">
                <input
                  type="checkbox"
                  checked={others[id] !== undefined}
                  onChange={() => {
                    setOthers({ ...others, [id]: others[id] === undefined ? "" : undefined });
                    setNothingElse(false);
                    setTrouble(null);
                  }}
                />
                <span>{text.routes[id].name}</span>
              </label>
            ))}
          <label className="s-chip">
            <input
              type="checkbox"
              checked={nothingElse}
              onChange={() => {
                setNothingElse(!nothingElse);
                setOthers({});
                setTrouble(null);
              }}
            />
            <span>{t.nothingElse}</span>
          </label>
        </div>
        <p
          id="others-note"
          className={at("others") ? "a-hint a-hint-bad" : "a-hint"}
          role={at("others") && "alert"}
        >
          {at("others") ?? t.othersHint}
        </p>
      </fieldset>
      {named.map((id) => (
        <Field
          key={id}
          id={`not-${id}`}
          label={t.whyNot(text.routes[id].name)}
          error={at(`not-${id}`)}
          // The person has just ticked it, so the next thing to do is to type here.
          autoFocus={others[id] === ""}
          maxLength={500}
          value={others[id]}
          onChange={(e) => {
            setOthers({ ...others, [id]: e.target.value });
            if (trouble?.field === `not-${id}`) setTrouble(null);
          }}
        />
      ))}
      {elsewhere(...fields) && <Message tone="weak" title={elsewhere(...fields)!} />}
      <div className="a-actions">
        <Button type="submit" kind="main" large busy={busy}>
          {t.save}
        </Button>
      </div>
    </form>
  );
}
