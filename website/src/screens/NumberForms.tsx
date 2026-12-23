"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import type { BatteryUnit, Identifier, NumberScheme } from "@/api/types";
import { text } from "@/text";
import { Button, Choice, Field, Message, SelectField, useSave } from "@/ui";
import { dayAndTime, fromDayAndTime, latinDigits } from "@/ui/format";
import type { NumbersData } from "./NumbersScreen";
import { factsFrom, isNumber, wrongFact, type TypedFacts, type Wrong } from "./number-facts";

const t = text.numbers;
type Status = Identifier["status"];

/** The field with the mistake gets the cursor, so nobody has to look for it. */
function useWrong(prefix = "") {
  const [wrong, setWrong] = useState<Wrong | null>(null);
  return {
    say(field: string, says: string) {
      setWrong({ field, says });
      document.getElementById(prefix + field)?.focus();
    },
    clear: () => setWrong(null),
    at: (field: string) => (wrong?.field === field ? wrong.says : undefined),
  };
}
const numberTrouble = (trouble: { field?: string; says: string } | null) =>
  trouble?.field === "value" ? t.taken : trouble?.field === "scheme" ? t.oneOfAKind : trouble?.says;

/** Says what is wrong with a number, or makes a disputed one clear. In both cases the old entry stays readable. */
export function ChangeNumber({
  number,
  add,
  change,
}: Pick<NumbersData, "add" | "change"> & { number: Identifier }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const adding = useSave(add);
  const changing = useSave(change);
  const id = `number-${number.id}-`;
  const { say, clear, at } = useWrong(id);
  const disputed = number.status === "DISPUTED";
  const options: Status[] = disputed
    ? ["ACTIVE", "WRONG", "UNREADABLE"]
    : ["WRONG", "UNREADABLE", "REPLACED", "DISPUTED"];
  const asks = status === "WRONG" || status === "REPLACED";
  const trouble = numberTrouble(adding.trouble ?? changing.trouble);

  async function submit(event: FormEvent) {
    event.preventDefault();
    clear();
    if (!status) return say("say", t.choose);
    if (asks && !isNumber(value)) return say("value", t.valueMissing);
    if (note.trim().length < 3) return say("note", t.noteMissing);
    const saved =
      asks && number.scheme !== "OWN_CODE"
        ? await adding.send({
            scheme: number.scheme,
            value: value.trim(),
            note: note.trim(),
            replaces: number.id,
            endsAs: status === "WRONG" ? "WRONG" : "REPLACED",
          })
        : await changing.send(number.id, { status, note: note.trim() });
    if (!saved) return;
    setOpen(false);
    router.refresh();
  }
  if (!open)
    return (
      <p>
        <Button kind={disputed ? "main" : "plain"} onClick={() => setOpen(true)}>
          {disputed ? t.clear : t.wrong}
        </Button>
      </p>
    );
  return (
    <form className="s-form s-inside" onSubmit={submit} noValidate>
      <Choice
        legend={disputed ? t.clearAsk(number.value) : t.wrongAsk(number.value)}
        name={`${id}say`}
        value={status}
        onChoose={(chosen) => {
          setStatus(chosen as Status);
          setNote(t.why[chosen as Status]);
          clear();
        }}
        options={options.map((o) => ({ value: o, label: t.say[o][0], about: t.say[o][1] }))}
      />
      {at("say") && <p className="a-hint a-hint-bad">{at("say")}</p>}
      {asks && (
        <Field
          id={`${id}value`}
          label={status === "WRONG" ? t.right : t.new}
          hint={t.rightHint}
          maxLength={256}
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            clear();
          }}
          error={at("value")}
        />
      )}
      {status && (
        <Field
          id={`${id}note`}
          label={t.note}
          maxLength={500}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            clear();
          }}
          error={at("note")}
        />
      )}
      {trouble && <Message tone="weak" title={trouble} />}
      <div className="a-actions">
        <Button type="submit" kind="main" busy={adding.busy || changing.busy}>
          {text.actions.save}
        </Button>
        <Button kind="quiet" onClick={() => setOpen(false)}>
          {text.actions.cancel}
        </Button>
      </div>
    </form>
  );
}

const schemes = Object.keys(t.where) as NumberScheme[];
export function AddNumber({ add, open: start }: Pick<NumbersData, "add"> & { open: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(start);
  const [scheme, setScheme] = useState<NumberScheme>(start ? "MAKER_SERIAL" : "ELECTRONICS_ID");
  const [value, setValue] = useState("");
  const { send, busy, trouble } = useSave(add);
  const { say, clear, at } = useWrong("new-");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!isNumber(value)) return say("value", t.valueMissing);
    if (!(await send({ scheme, value: value.trim() }))) return;
    setValue("");
    setOpen(false);
    router.refresh();
  }
  if (!open)
    return (
      <p className="s-add-number">
        <Button icon="plus" onClick={() => setOpen(true)}>
          {t.add}
        </Button>
      </p>
    );
  return (
    <form className="s-form s-inside" onSubmit={submit} noValidate>
      <div className="s-number-row">
        <Field
          id="new-value"
          label={t.value}
          hint={t.rightHint}
          maxLength={256}
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            clear();
          }}
          error={at("value")}
        />
        <SelectField
          id="new-scheme"
          label={t.kind}
          value={scheme}
          onChange={(e) => setScheme(e.target.value as NumberScheme)}
          options={schemes.map((s) => ({ value: s, label: t.where[s] }))}
        />
      </div>
      {trouble && <Message tone="weak" title={numberTrouble(trouble)!} />}
      <div className="a-actions">
        <Button type="submit" kind="main" busy={busy}>
          {text.actions.save}
        </Button>
        {!start && (
          <Button kind="quiet" onClick={() => setOpen(false)}>
            {text.actions.cancel}
          </Button>
        )}
      </div>
    </form>
  );
}

/** The counter of the new electronics starts at zero, so AERIS needs the number of the old ones once. */
export function ReplaceElectronics({
  now,
  old,
  known,
  replace,
}: Pick<NumbersData, "now" | "replace"> & { old: Identifier | null; known: number | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState(() => dayAndTime(now));
  const [cycles, setCycles] = useState("");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const { send, busy, trouble } = useSave(replace);
  const { say, clear, at } = useWrong("electronics-");
  async function submit(event: FormEvent) {
    event.preventDefault();
    clear();
    if (!when) return say("when", t.whenFuture);
    if (when > dayAndTime(new Date().toISOString())) return say("when", t.whenFuture);
    const counted = latinDigits(cycles).trim();
    if (counted && !/^\d{1,6}$/.test(counted)) return say("cycles", t.oldNumber);
    if (value.trim() && !isNumber(value)) return say("value", t.valueMissing);
    const saved = await send({
      changedAt: fromDayAndTime(when),
      ...(counted ? { oldCycles: Number(counted) } : {}),
      ...(note.trim().length >= 3 ? { note: note.trim() } : {}),
      ...(old ? { replaces: old.id } : {}),
      ...(value.trim() ? { newNumber: { scheme: "ELECTRONICS_ID" as const, value: value.trim() } } : {}),
    });
    if (!saved) return;
    setOpen(false);
    router.refresh();
  }
  if (!open)
    return (
      <p>
        <Button icon="swap" onClick={() => setOpen(true)}>
          {t.electronicsDo}
        </Button>
      </p>
    );
  const refused = (field: string, says: string) => (trouble?.field === field ? says : undefined);
  const elsewhere = trouble && !["changedAt", "oldCycles", "newNumber.value"].includes(trouble.field ?? "");
  return (
    <form className="s-form s-inside" onSubmit={submit} noValidate>
      <div className="s-form s-two">
        <Field
          id="electronics-when"
          type="datetime-local"
          label={t.when}
          max={dayAndTime(now)}
          value={when}
          onChange={(e) => {
            setWhen(e.target.value);
            clear();
          }}
          error={at("when") ?? refused("changedAt", t.whenWrong)}
        />
        <Field
          id="electronics-cycles"
          inputMode="numeric"
          label={t.old}
          hint={t.oldHint(known)}
          value={cycles}
          onChange={(e) => {
            setCycles(e.target.value);
            clear();
          }}
          error={at("cycles") ?? refused("oldCycles", t.oldWrong)}
        />
        <Field
          id="electronics-value"
          label={t.newElectronics}
          hint={old ? t.ends(old.value) : t.empty}
          maxLength={256}
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            clear();
          }}
          error={at("value") ?? refused("newNumber.value", t.taken)}
        />
        <Field
          id="electronics-note"
          label={t.note}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>
      {elsewhere && <Message tone="weak" title={trouble.says} />}
      <div className="a-actions">
        <Button type="submit" kind="main" busy={busy}>
          {t.electronicsSave}
        </Button>
        <Button kind="quiet" onClick={() => setOpen(false)}>
          {text.actions.cancel}
        </Button>
      </div>
    </form>
  );
}

const statuses = Object.keys(t.eu) as NonNullable<BatteryUnit["euStatus"]>[];
export function ChangeFacts({
  start,
  today,
  battery,
  save,
}: Pick<NumbersData, "save"> & { start: TypedFacts; today: string; battery: boolean }) {
  const router = useRouter();
  const [typed, setTyped] = useState(start);
  const [saved, setSaved] = useState(false);
  const { send, busy, trouble } = useSave(save);
  const { say, clear, at } = useWrong();
  const put = (field: keyof TypedFacts) => (e: { target: { value: string } }) => {
    setTyped({ ...typed, [field]: e.target.value });
    setSaved(false);
    clear();
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!typed.code.trim()) return say("code", t.codeWrong);
    const slip = wrongFact(typed, today);
    if (slip) return say(slip.field, slip.says);
    const renamed = typed.code.trim().toUpperCase() !== start.code;
    const answer = await send({
      ...(renamed ? { code: typed.code.trim() } : {}),
      ...(battery ? { battery: factsFrom(typed) ?? { euStatus: "ORIGINAL" as const } } : {}),
    });
    if (!answer) return;
    setTyped({ ...typed, code: answer.value.code });
    setSaved(true);
    router.refresh();
  }
  return (
    <form className="s-form" onSubmit={submit} noValidate>
      <Field
        id="code"
        label={t.fact.code}
        hint={t.codeHint}
        maxLength={64}
        value={typed.code}
        onChange={put("code")}
        error={at("code") ?? (trouble?.field === "code" ? t.codeTaken : undefined)}
      />
      {battery && (
        <>
          <Field
            id="manufacturedMonth"
            type="month"
            placeholder="2025-03"
            max={today.slice(0, 7)}
            label={t.fact.manufacturedMonth}
            value={typed.manufacturedMonth}
            onChange={put("manufacturedMonth")}
            error={at("manufacturedMonth")}
          />
          <Field
            id="firstUsedOn"
            type="date"
            max={today}
            label={t.fact.firstUsedOn}
            value={typed.firstUsedOn}
            onChange={put("firstUsedOn")}
            error={at("firstUsedOn")}
          />
          <Field
            id="manufacturedPlace"
            label={t.fact.manufacturedPlace}
            maxLength={200}
            value={typed.manufacturedPlace}
            onChange={put("manufacturedPlace")}
          />
          <Field
            id="batchCode"
            label={t.fact.batchCode}
            maxLength={128}
            value={typed.batchCode}
            onChange={put("batchCode")}
          />
          <SelectField
            id="euStatus"
            label={t.fact.euStatus}
            value={typed.euStatus}
            onChange={put("euStatus")}
            options={statuses.map((value) => ({ value, label: t.eu[value] }))}
          />
        </>
      )}
      {trouble && trouble.field !== "code" && <Message tone="weak" title={trouble.says} />}
      {saved && !trouble && <Message tone="good" title={t.saved} />}
      <div className="a-actions">
        <Button type="submit" kind="main" busy={busy}>
          {t.save}
        </Button>
      </div>
    </form>
  );
}
