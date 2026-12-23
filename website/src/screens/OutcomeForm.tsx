"use client";
import { useState } from "react";
import type { Outcome } from "@/api/types";
import { text } from "@/text";
import { Button, ButtonLink, Choice, Field, Message, Saved, SelectField, TextArea, useSave } from "@/ui";
import { moneyOf } from "./decision-facts";
import type { OutcomeData } from "./OutcomeScreen";

const t = text.outcome;
const choices = () => Object.entries(t.choices).map(([value, [label, about]]) => ({ value, label, about }));
/** The riyal first, because AERIS starts in Qatar. */
const currencies = ["QAR", "AED", "SAR", "EUR", "USD", "GBP"];

export function OutcomeForm({ save, back }: { save: OutcomeData["save"]; back: string }) {
  const [outcome, setOutcome] = useState<Outcome["outcome"] | null>(null);
  const [note, setNote] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState(currencies[0]);
  const [saved, setSaved] = useState(false);
  const { send, busy, setTrouble, at, elsewhere } = useSave(save);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!outcome) return setTrouble({ field: "outcome", says: t.chooseFirst });
    const value = amount.trim() ? moneyOf(amount) : null;
    if (amount.trim() && value == null) {
      setTrouble({ field: "money", says: t.wrongMoney });
      return document.getElementById("money")?.focus();
    }
    const answer = await send({
      outcome,
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(value == null ? {} : { moneySaved: { amount: value, currency } }),
    });
    if (answer) setSaved(true);
  }
  if (saved)
    return (
      <Saved
        title={t.saved}
        actions={
          <>
            <ButtonLink kind="main" href="/">
              {text.decide.toQueue}
            </ButtonLink>
            <ButtonLink href={back}>{text.decide.seeIt}</ButtonLink>
          </>
        }
      >
        {t.savedWhat}
      </Saved>
    );
  return (
    <form onSubmit={submit} className="s-form" noValidate>
      <div>
        <Choice
          legend={t.legend}
          name="outcome"
          value={outcome}
          options={choices()}
          onChoose={(value) => {
            setOutcome(value as Outcome["outcome"]);
            setTrouble(null);
          }}
        />
        {at("outcome") && (
          <p className="a-hint a-hint-bad" role="alert">
            {at("outcome")}
          </p>
        )}
      </div>
      <TextArea
        id="note"
        label={t.note}
        hint={t.noteHint}
        maxLength={4000}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="s-money">
        <Field
          id="money"
          label={t.money}
          hint={t.moneyHint}
          error={at("money")}
          inputMode="text"
          autoComplete="off"
          maxLength={20}
          value={amount}
          onChange={(e) => {
            setAmount(e.target.value);
            setTrouble(null);
          }}
        />
        <SelectField
          id="currency"
          label={t.currency}
          value={currency}
          onChange={(e) => setCurrency(e.target.value)}
          options={currencies.map((c) => ({ value: c, label: c }))}
        />
      </div>
      {elsewhere("outcome", "money") && <Message tone="weak" title={elsewhere("outcome", "money")!} />}
      <div className="a-actions">
        <Button type="submit" kind="main" large busy={busy}>
          {t.save}
        </Button>
      </div>
    </form>
  );
}
