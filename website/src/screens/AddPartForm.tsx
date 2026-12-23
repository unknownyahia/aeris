"use client";
import { useState, type FormEvent } from "react";
import type { NewPart, NumberCheck, NumberScheme, PartSummary } from "@/api/types";
import { text } from "@/text";
import {
  Button,
  ButtonLink,
  Choice,
  Columns,
  Field,
  FileField,
  Icon,
  Message,
  Panel,
  QrCode,
  SelectField,
  TextArea,
  TypePlate,
  useFiles,
  useSave,
} from "@/ui";
import { amount, calendarDay, monthYear } from "@/ui/format";
import { Link } from "@/ui/link";
import type { AddedPart, AddPartData } from "./AddPartScreen";
import {
  counts,
  factsFrom,
  isMonth,
  isNumber,
  typedFacts,
  wrongFact,
  type TypedFacts,
  type Wrong,
} from "./number-facts";
import { OtherBattery } from "./OtherBattery";
import { useAnswer } from "./use-answer";

const t = text.addPart;
const n = text.numbers;
type Has = "number" | "none" | "electronics";
type Reason = keyof typeof t.reasons;
const schemes = Object.keys(n.where) as NumberScheme[];

/** Shorter words would find everything. */
const enough = (words: string) => isNumber(words) && words.trim().length >= 3;

export function AddPartForm({
  now,
  models,
  model: named,
  check,
  find,
  save,
  organisationId,
  addsModels,
  swaps,
}: Omit<AddPartData, "who" | "may"> & {
  organisationId: string;
  addsModels: boolean;
  /** This person may put it into a drone. */
  swaps: boolean;
}) {
  // Most batteries are of the model that the organisation has most of.
  const [typeId, setTypeId] = useState(
    () => models.find((m) => m.id === named)?.id ?? [...models].sort((a, b) => b.inUse - a.inUse)[0].id,
  );
  const [has, setHas] = useState<Has>("number");
  const [scheme, setScheme] = useState<NumberScheme>("MAKER_SERIAL");
  const [number, setNumber] = useState("");
  /** What somebody says about a number that is used already. */
  const [same, setSame] = useState<"yes" | "no" | null>(null);
  const [how, setHow] = useState("");
  const [reason, setReason] = useState<Reason>("gone");
  const [more, setMore] = useState("");
  const [facts, setFacts] = useState<TypedFacts>(typedFacts("", undefined));
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [added, setAdded] = useState<AddedPart | null>(null);
  const files = useFiles(organisationId);
  const [waits, setWaits] = useState(false);
  const { send, busy, trouble, setTrouble } = useSave(save);
  const [words, setWords] = useState("");
  const seen = useAnswer<NumberCheck>(`${typeId} ${number}`);
  const found = useAnswer<PartSummary[]>(words);
  const lookFor = (type: string, value: string) =>
    seen.ask(enough(value) ? `${type} ${value}` : null, () => check(type, value));
  const today = calendarDay(now);
  const model = models.find((m) => m.id === typeId) ?? models[0];

  const checked = seen.value;
  const taken = checked?.same.filter((m) => counts(m)) ?? [];
  const before = checked?.same.filter((m) => !counts(m)) ?? [];
  const isTaken = taken.length > 0 || !!checked?.elsewhere;
  const say = (field: string, says: string) => {
    setWrong({ field, says });
    document.getElementById(field)?.focus();
  };
  const at = (field: string) => (wrong?.field === field ? wrong.says : undefined);
  const clear = () => {
    setWrong(null);
    setTrouble(null);
  };
  const type = (value: string) => {
    setNumber(value);
    setSame(null);
    clear();
    lookFor(typeId, value);
  };
  const fact = (field: keyof TypedFacts) => (e: { target: { value: string } }) => {
    setFacts({ ...facts, [field]: e.target.value });
    clear();
  };

  function start() {
    // The next battery of the pile is mostly the same model, from the same month.
    setNumber("");
    setSame(null);
    setHow("");
    setMore("");
    setFacts({ ...facts, code: "" });
    files.clear();
    setAdded(null);
    clear();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    clear();
    if (has === "electronics") return say("find", t.findHint);
    if (has === "number") {
      if (!isNumber(number)) return say("number", n.valueMissing);
      if (isTaken && same !== "no") return say("number", taken.length ? t.decide : t.elsewhere);
      if (isTaken && how.trim().length < 3) return say("how", t.howMissing);
    }
    if (has === "none" && reason === "other" && more.trim().length < 3) return say("more", t.moreMissing);
    const slip = wrongFact(facts, today);
    if (slip) return say(slip.field, slip.says);
    const body: NewPart = {
      typeId,
      ...(facts.code.trim() ? { code: facts.code.trim() } : {}),
      ...(has === "number"
        ? {
            identifiers: [
              {
                scheme,
                value: number.trim(),
                ...(isTaken ? { disputed: true, note: how.trim() } : {}),
              },
            ],
          }
        : {
            noNumberReason: [reason === "other" ? null : t.reasons[reason], more.trim() || null]
              .filter(Boolean)
              .join(". "),
          }),
      battery: factsFrom(facts),
    };
    setWaits(true);
    const photos = await files.ready();
    setWaits(false);
    if (!photos) return setTrouble({ says: text.files.notReady });
    const answer = await send(body, photos);
    if (answer) {
      setAdded(answer.value);
      window.scrollTo({ top: 0 });
    } else lookFor(typeId, number);
  }

  if (added) {
    const { part, photosLost } = added;
    return (
      <Columns main={0}>
        <Panel>
          <div className="s-added" role="status">
            {part.labels[0] && <QrCode value={part.labels[0].url} size={132} label="" />}
            <div>
              <h2 className="a-subtitle">{t.done(part.code)}</h2>
              <p className="a-lead">{t.doneWhat}</p>
              {photosLost && <Message tone="worn" title={t.photosLost} />}
              <div className="a-actions">
                <Button kind="main" icon="plus" large onClick={start}>
                  {t.nextOne}
                </Button>
                <ButtonLink icon="print" large href={`/parts/${part.id}/label`}>
                  {text.actions.print}
                </ButtonLink>
                <ButtonLink icon="bench" large href={`/parts/${part.id}/test`}>
                  {t.test}
                </ButtonLink>
                {swaps && (
                  <ButtonLink icon="drone" large href={`/parts/${part.id}/swap`}>
                    {t.putIn}
                  </ButtonLink>
                )}
                <ButtonLink kind="quiet" large href={`/parts/${part.id}`}>
                  {t.toIt(part.code)}
                </ButtonLink>
              </div>
            </div>
          </div>
        </Panel>
      </Columns>
    );
  }

  const troubled =
    trouble &&
    (trouble.field === "code"
      ? n.codeTaken
      : trouble.field?.startsWith("identifiers")
        ? n.taken
        : trouble.says);
  return (
    <form onSubmit={submit} noValidate>
      <Columns main={1.9}>
        <div className="a-stack">
          <Panel>
            <div className="s-form s-first">
              <SelectField
                id="model"
                label={t.model}
                value={typeId}
                onChange={(e) => {
                  setTypeId(e.target.value);
                  setSame(null);
                  lookFor(e.target.value, number);
                }}
                options={models.map((m) => ({
                  value: m.id,
                  label: `${m.maker} ${m.battery ? t.modelOf(m.code, amount(m.battery.ratedCapacityAh)) : m.code}`,
                }))}
              />
              {addsModels && (
                <p className="a-note">
                  <Link href="/models/new?then=battery">{t.another}</Link>
                </p>
              )}
              <Choice
                legend={t.plate}
                name="has"
                value={has}
                onChoose={(value) => {
                  setHas(value as Has);
                  clear();
                }}
                options={(Object.keys(t.has) as Has[]).map((value) => ({
                  value,
                  label: t.has[value][0],
                  about: t.has[value][1],
                }))}
              />
            </div>

            {has === "number" && (
              <div className="s-form">
                <div className="s-number-row">
                  <Field
                    id="number"
                    label={t.number}
                    hint={t.numberHint}
                    maxLength={256}
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    value={number}
                    onChange={(e) => type(e.target.value)}
                    error={at("number")}
                  />
                  <SelectField
                    id="scheme"
                    label={t.kind}
                    value={scheme}
                    onChange={(e) => setScheme(e.target.value as NumberScheme)}
                    options={schemes.map((value) => ({ value, label: n.where[value] }))}
                  />
                </div>
                <div aria-live="polite" className="s-found-number">
                  {checked && !isTaken && before.length === 0 && (
                    <p className="s-free">
                      <Icon name="check" size={20} weight={2.6} />
                      {t.free}
                    </p>
                  )}
                  {before.map((m) => (
                    <div key={m.part.id} className="s-hint">
                      <p>{t.takenWas(m.part.code, n.states[m.status])}</p>
                      <OtherBattery part={m.part} number={m.value} />
                      <Link href={`/parts/${m.part.id}`}>{t.open(m.part.code)}</Link>
                    </div>
                  ))}
                  {checked?.alike.map((m) => (
                    <div key={m.part.id + m.value} className="s-hint">
                      <p>{t.alike(m.part.code, m.value)}</p>
                      <Link href={`/parts/${m.part.id}`}>{t.open(m.part.code)}</Link>
                    </div>
                  ))}
                </div>
                {taken.length > 0 && (
                  <div className="s-clash">
                    <p className="a-strong">{t.taken(taken[0].part.code)}</p>
                    <OtherBattery part={taken[0].part} number={taken[0].value} />
                    <Choice
                      legend={t.same}
                      name="same"
                      value={same}
                      onChoose={(value) => {
                        setSame(value as "yes" | "no");
                        clear();
                      }}
                      options={(["yes", "no"] as const).map((value) => {
                        const [label, about] = value === "yes" ? t.sameYes(taken[0].part.code) : t.sameNo;
                        return { value, label, about };
                      })}
                    />
                    {same === "yes" && (
                      <ButtonLink kind="main" href={`/parts/${taken[0].part.id}`}>
                        {t.open(taken[0].part.code)}
                      </ButtonLink>
                    )}
                  </div>
                )}
                {taken.length === 0 && checked?.elsewhere && (
                  <div className="s-clash">
                    <p className="a-strong">{t.elsewhere}</p>
                    <p className="a-note">{t.elsewhereWhat}</p>
                    <label className="a-choice">
                      <input
                        type="checkbox"
                        checked={same === "no"}
                        onChange={(e) => setSame(e.target.checked ? "no" : null)}
                      />
                      <strong>{t.elsewhereAdd}</strong>
                    </label>
                  </div>
                )}
                {isTaken && same === "no" && (
                  <TextArea
                    id="how"
                    label={t.how}
                    hint={t.howHint}
                    maxLength={500}
                    value={how}
                    onChange={(e) => {
                      setHow(e.target.value);
                      clear();
                    }}
                    error={at("how")}
                  />
                )}
              </div>
            )}

            {has === "none" && (
              <div className="s-form s-two">
                <SelectField
                  id="reason"
                  label={t.why}
                  value={reason}
                  onChange={(e) => setReason(e.target.value as Reason)}
                  options={(Object.keys(t.reasons) as Reason[]).map((value) => ({
                    value,
                    label: t.reasons[value],
                  }))}
                />
                <Field
                  id="more"
                  label={t.more}
                  maxLength={400}
                  value={more}
                  onChange={(e) => {
                    setMore(e.target.value);
                    clear();
                  }}
                  error={at("more")}
                />
              </div>
            )}

            {has !== "electronics" && (
              <div className="s-form">
                <FileField
                  id="files"
                  files={files}
                  label={has === "number" ? t.photo : t.photoOfAll}
                  hint={t.photoHint}
                />
              </div>
            )}

            {has === "electronics" && (
              <div className="s-form">
                <Field
                  id="find"
                  label={t.find}
                  hint={t.findHint}
                  autoComplete="off"
                  spellCheck={false}
                  value={words}
                  onChange={(e) => {
                    const typed = e.target.value;
                    setWords(typed);
                    clear();
                    found.ask(enough(typed) ? typed : null, () => find(typed));
                  }}
                  error={at("find")}
                />
                <ul className="s-finds" aria-live="polite">
                  {found.value?.map((p) => (
                    <li key={p.id}>
                      <Link href={`/parts/${p.id}/number#electronics`}>
                        <OtherBattery part={p} number={p.serialNumber ?? undefined} />
                      </Link>
                    </li>
                  ))}
                  {found.value?.length === 0 && <li className="a-note">{t.foundNone}</li>}
                </ul>
              </div>
            )}
          </Panel>

          {has !== "electronics" && (
            <Panel title={t.facts}>
              <p className="a-note s-under-title">{t.factsWhat}</p>
              <div className="s-form s-two">
                <Field
                  id="manufacturedMonth"
                  type="month"
                  placeholder="2025-03"
                  max={today.slice(0, 7)}
                  label={n.fact.manufacturedMonth}
                  hint={n.monthHint}
                  value={facts.manufacturedMonth}
                  onChange={fact("manufacturedMonth")}
                  error={at("manufacturedMonth")}
                />
                <Field
                  id="firstUsedOn"
                  type="date"
                  max={today}
                  label={n.fact.firstUsedOn}
                  value={facts.firstUsedOn}
                  onChange={fact("firstUsedOn")}
                  error={at("firstUsedOn")}
                />
              </div>
              <details
                className="s-details"
                open={["code", "manufacturedPlace", "batchCode"].includes(wrong?.field ?? "") || undefined}
              >
                <summary>{t.details}</summary>
                <div className="s-form s-three">
                  <Field
                    id="manufacturedPlace"
                    label={n.fact.manufacturedPlace}
                    maxLength={200}
                    value={facts.manufacturedPlace}
                    onChange={fact("manufacturedPlace")}
                  />
                  <Field
                    id="batchCode"
                    label={n.fact.batchCode}
                    maxLength={128}
                    value={facts.batchCode}
                    onChange={fact("batchCode")}
                  />
                  <Field
                    id="code"
                    label={n.fact.code}
                    hint={n.codeHint}
                    maxLength={64}
                    value={facts.code}
                    onChange={fact("code")}
                    error={at("code")}
                  />
                </div>
              </details>
            </Panel>
          )}
        </div>

        <aside className="s-watch">
          <Panel dark>
            <TypePlate
              small
              maker={model.maker || model.code}
              what={model.code}
              facts={[
                {
                  label: t.number,
                  value:
                    has === "number" && number.trim() ? (
                      <span className="s-long">{number.trim()}</span>
                    ) : (
                      <span className="s-not-stated">
                        {has === "none" ? text.battery.plate.noSerial : "–"}
                      </span>
                    ),
                },
                {
                  label: text.battery.plate.made,
                  value: isMonth(facts.manufacturedMonth) ? (
                    monthYear(`${facts.manufacturedMonth}-15T00:00:00Z`)
                  ) : (
                    <span className="s-not-stated">–</span>
                  ),
                },
              ]}
              foot={[
                {
                  label: n.fact.code,
                  value: facts.code.trim() ? (
                    facts.code.trim().toUpperCase()
                  ) : (
                    <span className="s-not-stated">{t.next}</span>
                  ),
                },
              ]}
            />
            {troubled && <Message tone="weak" title={troubled} />}
            <div className="s-watch-end">
              {has !== "electronics" && same !== "yes" && (
                <Button type="submit" kind="field" large wide busy={busy || waits}>
                  {t.save}
                </Button>
              )}
              <ButtonLink kind="field-plain" wide href="/parts">
                {text.actions.cancel}
              </ButtonLink>
            </div>
          </Panel>
        </aside>
      </Columns>
    </form>
  );
}
