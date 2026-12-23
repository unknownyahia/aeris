"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { text } from "@/text";
import {
  Button,
  ButtonLink,
  Columns,
  Field,
  Icon,
  Message,
  Panel,
  SelectField,
  TextArea,
  TypePlate,
  useSave,
} from "@/ui";
import { amount, withUnit } from "@/ui/format";
import { unit as unitName } from "./battery-facts";
import {
  blank,
  isFilled,
  modelFrom,
  numbers,
  numberTyped,
  passportShapes,
  placeOf,
  slips,
  sum,
  type Doc,
  type Entry,
  type Row,
  type Shape,
  type Slip,
  type TypedModel,
} from "./model-facts";
import type { ModelFormData } from "./ModelFormScreen";

const t = text.model;
const classes = Object.keys(t.classes) as TypedModel["euBatteryClass"][];
const named = (field: string) => t.fields[field]?.[0] ?? t.inputs[field]?.name ?? field;
/** Dots belong to the names of the API and not to the ids of a page. */
const idOf = (place: string) => place.replaceAll(".", "-");

/**
 * The form of a battery model. On one side the values, each with the words of the maker and its document. On the other
 * side the type plate, which fills itself while somebody types, so a slip is seen at once.
 */
export function ModelForm({
  start,
  today,
  rated,
  inUse,
  backHref,
  then,
  save,
}: {
  start: TypedModel;
  today: string;
  /** The capacity before the change. Another one means new results for every battery of this model. */
  rated: number | null;
  inUse: number;
  backHref: string;
  then?: ModelFormData["then"];
  save: ModelFormData["save"];
}) {
  const router = useRouter();
  const [typed, setTyped] = useState(start);
  const [tried, setTried] = useState(false);
  const { send, busy, trouble, setTrouble } = useSave(save);
  const found = slips(typed, today);
  const change = (part: Partial<TypedModel>) => {
    setTyped((now) => ({ ...now, ...part }));
    setTrouble(null);
  };
  const setEntry = (field: string, part: Partial<Entry>) =>
    setTyped((now) => {
      setTrouble(null);
      const old = now.entries[field] ?? blank(now.docs[0].id);
      return { ...now, entries: { ...now.entries, [field]: { ...old, ...part } } };
    });
  const refused = placeOf(trouble?.field, typed);
  /** A slip in a filled value shows at once. What is only missing shows after the first try to save. */
  const at = (place: string): Slip | undefined => {
    if (refused === place) return { field: place, says: trouble!.says };
    const slip = found.find((s) => s.field === place);
    return slip && (tried || slip.use || isUnitSlip(slip, typed)) ? slip : undefined;
  };
  const repair = ({ use }: Slip) => use && setEntry(use.field, { rows: [{ value: use.value }] });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (found.length) {
      const { field, says } = found[0];
      const first = document.getElementById(idOf(field) + (says === t.slips.words ? "-words" : ""));
      first?.closest("details")?.setAttribute("open", "");
      first?.focus();
      return;
    }
    const answer = await send(modelFrom(typed));
    if (answer) router.push(then ? `/parts/new?model=${answer.value.id}` : `/models/${answer.value.id}`);
  }

  const now = numberTyped(typed.entries.ratedCapacityAh?.rows[0]?.value);
  const shared = { typed, at, setEntry, repair };
  return (
    <form onSubmit={submit} noValidate>
      <Columns main={2.1}>
        <div className="a-stack">
          <Panel title={t.which}>
            <div className="s-form s-three">
              <Field
                id="maker"
                label={t.maker}
                maxLength={63}
                value={typed.maker}
                onChange={(e) => change({ maker: e.target.value })}
                error={at("maker")?.says}
              />
              <Field
                id="code"
                label={t.code}
                hint={t.codeHint}
                maxLength={64}
                value={typed.code}
                onChange={(e) => change({ code: e.target.value })}
                error={at("code")?.says}
              />
              <Field
                id="makerPartNumber"
                label={t.partNumber}
                hint={t.partNumberHint}
                maxLength={128}
                value={typed.makerPartNumber}
                onChange={(e) => change({ makerPartNumber: e.target.value })}
              />
            </div>
          </Panel>

          <Panel title={t.docs}>
            <p className="a-note s-under-title">{t.docsWhat}</p>
            <Documents docs={typed.docs} at={at} today={today} change={(docs) => change({ docs })} />
          </Panel>

          <Panel title={t.says}>
            <p className="a-note s-under-title">{t.empty}</p>
            <div className="s-facts-form">
              {Object.entries(numbers).map(([field, shape]) => (
                <Fact key={field} {...shared} field={field} shape={shape} />
              ))}
            </div>
          </Panel>

          <Panel title={t.passport}>
            <p className="a-note s-under-title">{t.passportWhat}</p>
            <div className="s-class">
              <SelectField
                id="euBatteryClass"
                label={t.class}
                hint={t.classHint}
                value={typed.euBatteryClass}
                onChange={(e) => change({ euBatteryClass: e.target.value as TypedModel["euBatteryClass"] })}
                options={classes.map((value) => ({ value, label: t.classes[value] }))}
              />
            </div>
            {(["publicFields.", "restrictedFields."] as const).map((under) => (
              <section key={under} className="s-passport">
                <h3 className="a-strong">{under === "publicFields." ? t.open : t.restricted}</h3>
                {Object.entries(passportShapes)
                  .filter(([field]) => field.startsWith(under))
                  .map(([field, shape]) => {
                    const slip = at(field);
                    return (
                      <details key={field} open={!!slip || undefined}>
                        <summary>
                          <span>{named(field)}</span>
                          {isFilled(typed.entries[field]) && (
                            <span className={slip ? "a-weak a-tone" : "a-good a-tone"}>
                              <Icon name={slip ? "alert" : "check"} size={18} weight={2.6} />
                            </span>
                          )}
                        </summary>
                        <Fact {...shared} field={field} shape={shape} inside />
                      </details>
                    );
                  })}
              </section>
            ))}
          </Panel>
        </div>

        <aside className="s-watch">
          <Panel dark title={t.check}>
            <TypePlate
              small
              maker={typed.maker.trim() || t.maker}
              what={typed.code.trim() || t.code}
              facts={plate(typed)}
            />
            <ul className="a-lines s-watch-lines">
              {sum(typed) && (
                <li className="a-line-icon">
                  <Icon name="bench" size={21} />
                  <p>{sum(typed)}</p>
                </li>
              )}
              <li className="a-line-icon">
                <Icon name={found.length ? "clock" : "check"} size={21} weight={2.2} />
                <p>{found.length ? t.left(found.length) : t.allRight}</p>
              </li>
              {rated != null && now != null && now !== rated && inUse > 0 && (
                <li className="a-line-icon">
                  <Icon name="battery" size={21} />
                  <p>{t.again}</p>
                </li>
              )}
            </ul>
            {trouble && <Message tone="weak" title={trouble.says} />}
            <div className="s-watch-end">
              <Button type="submit" kind="field" large wide busy={busy}>
                {t.save}
              </Button>
              <ButtonLink kind="field-plain" wide href={backHref}>
                {text.actions.cancel}
              </ButtonLink>
            </div>
          </Panel>
        </aside>
      </Columns>
    </form>
  );
}

/** Wrong whatever comes later: two numbers contradict each other. */
const isUnitSlip = ({ field }: Slip, typed: TypedModel) =>
  ["ratedEnergyWh", "massKg", "minimumVoltageV", "maximumVoltageV", "cellsInSeries"].includes(field) &&
  isFilled(typed.entries[field]) &&
  numberTyped(typed.entries[field].rows[0].value) != null &&
  !!typed.entries[field].words.trim();

function plate(typed: TypedModel) {
  const { plate: names } = text.battery;
  const value = (field: string) => {
    const number = numberTyped(typed.entries[field]?.rows[0]?.value);
    return number == null ? (
      <span className="s-not-stated">–</span>
    ) : (
      withUnit(amount(number), t.fields[field][1])
    );
  };
  return [
    { label: names.capacity, value: value("ratedCapacityAh") },
    { label: names.voltage, value: value("nominalVoltageV") },
    { label: names.energy, value: value("ratedEnergyWh") },
    { label: names.weight, value: value("massKg") },
  ];
}

type At = (place: string) => Slip | undefined;

function Documents({
  docs,
  at,
  today,
  change,
}: {
  docs: Doc[];
  at: At;
  today: string;
  change: (docs: Doc[]) => void;
}) {
  const put = (i: number, part: Partial<Doc>) =>
    change(docs.map((d, n) => (n === i ? { ...d, ...part } : d)));
  return (
    <>
      <ol className="s-docs">
        {docs.map((doc, i) => (
          <li key={doc.id}>
            <span className="s-doc-number" aria-hidden="true">
              {i + 1}
            </span>
            <Field
              id={`docs-${i}-name`}
              label={t.docName}
              placeholder={i === 0 ? t.docNameHint : undefined}
              maxLength={180}
              value={doc.name}
              onChange={(e) => put(i, { name: e.target.value })}
              error={at(`docs.${i}.name`)?.says}
            />
            <Field
              id={`docs-${i}-url`}
              type="url"
              label={t.docUrl}
              hint={i === 0 ? t.docUrlHint : undefined}
              placeholder="https://"
              maxLength={2000}
              value={doc.url}
              onChange={(e) => put(i, { url: e.target.value })}
              error={at(`docs.${i}.url`)?.says}
            />
            <Field
              id={`docs-${i}-readOn`}
              type="date"
              label={t.docDay}
              max={today}
              value={doc.readOn}
              onChange={(e) => put(i, { readOn: e.target.value })}
              error={at(`docs.${i}.readOn`)?.says}
            />
            {docs.length > 1 && (
              <button
                type="button"
                className="s-remove"
                aria-label={t.removeDoc(doc.name)}
                title={t.removeDoc(doc.name)}
                onClick={() => change(docs.filter((_, n) => n !== i))}
              >
                <Icon name="close" size={20} />
              </button>
            )}
          </li>
        ))}
      </ol>
      <Button
        icon="plus"
        kind="quiet"
        onClick={() =>
          change([...docs, { id: Math.max(...docs.map((d) => d.id)) + 1, name: "", url: "", readOn: today }])
        }
      >
        {t.addDoc}
      </Button>
    </>
  );
}

/** One value. The words of the maker and the document appear as soon as there is a value. */
function Fact({
  typed,
  at,
  setEntry,
  repair,
  field,
  shape,
  inside,
}: {
  typed: TypedModel;
  at: At;
  setEntry: (field: string, part: Partial<Entry>) => void;
  repair: (slip: Slip) => void;
  field: string;
  shape: Shape;
  inside?: boolean;
}) {
  const entry = typed.entries[field] ?? blank(typed.docs[0].id);
  const filled = isFilled(entry);
  const slip = at(field);
  // Without words the value itself is fine, so the message belongs to the words.
  const words = slip?.says === t.slips.words;
  const id = idOf(field);
  const doc = typed.docs.some((d) => d.id === entry.doc) ? entry.doc : typed.docs[0].id;
  return (
    <div className={inside ? "s-fact s-fact-inside" : "s-fact"}>
      <div className="s-fact-value">
        <Values
          {...{ field, shape, id }}
          rows={entry.rows}
          bare={inside}
          error={words ? undefined : slip?.says}
          set={(rows) => setEntry(field, { rows, doc })}
        />
        {slip?.use && (
          <Button onClick={() => repair(slip)}>
            {t.use(`${slip.use.value} ${t.fields[slip.use.field][1]}`)}
          </Button>
        )}
      </div>
      {filled && (
        <div className="s-fact-source">
          <Field
            id={`${id}-words`}
            label={t.words}
            aria-label={t.wordsOf(named(field))}
            maxLength={2000}
            value={entry.words}
            onChange={(e) => setEntry(field, { words: e.target.value, doc })}
            error={words ? slip!.says : undefined}
          />
          <SelectField
            id={`${id}-doc`}
            label={t.where}
            aria-label={t.whereOf(named(field))}
            value={String(doc)}
            onChange={(e) => setEntry(field, { doc: Number(e.target.value) })}
            options={typed.docs.map((d, i) => ({
              value: String(d.id),
              label: `${i + 1} ${d.name.trim() || t.docName}`,
            }))}
          />
          <Field
            id={`${id}-page`}
            label={t.page}
            aria-label={t.pageOf(named(field))}
            maxLength={12}
            value={entry.page}
            onChange={(e) => setEntry(field, { page: e.target.value, doc })}
          />
        </div>
      )}
    </div>
  );
}

/** The inputs for one value: a number, a choice, some values that belong together, or a list of them. */
function Values({
  field,
  shape,
  id,
  rows,
  bare,
  error,
  set,
}: {
  field: string;
  shape: Shape;
  id: string;
  rows: Row[];
  /** Inside an opened line, whose title says the name already. */
  bare?: boolean;
  error?: string;
  set: (rows: Row[]) => void;
}): ReactNode {
  const parts = t.inputs[field]?.parts ?? {};
  const label = named(field);
  const hint = t.inputs[field]?.hint;
  const put = (i: number, key: string, value: string) =>
    set(rows.map((row, n) => (n === i ? { ...row, [key]: value } : row)));
  if (shape.is === "choices" && field === "chemistry")
    return (
      <SelectField
        id={id}
        label={label}
        error={error}
        value={rows[0]?.value ?? ""}
        onChange={(e) => set([{ value: e.target.value }])}
        options={[
          { value: "", label: t.nothing },
          ...shape.of.map((value) => ({ value, label: t.chemistry[value as keyof typeof t.chemistry] })),
        ]}
      />
    );
  if (shape.is === "choices")
    return (
      <fieldset className="s-signs">
        <legend className="a-only-read">{label}</legend>
        {shape.of.map((value, i) => (
          <label key={value}>
            <input
              id={i === 0 ? id : undefined}
              type="checkbox"
              checked={rows.some((r) => r.value === value)}
              onChange={(e) =>
                set(
                  e.target.checked
                    ? [...rows.filter((r) => r.value), { value }]
                    : rows.filter((r) => r.value !== value),
                )
              }
            />
            <span>{t.markings[value]}</span>
          </label>
        ))}
      </fieldset>
    );
  if (shape.is === "one" || shape.is === "words") {
    const { kind, unit } = shape.is === "one" ? shape.one : { kind: "long" as const, unit: undefined };
    const common = {
      id,
      label: bare ? t.head.value : label,
      hint,
      error,
      value: rows[0]?.value ?? "",
      onChange: (e: { target: { value: string } }) => put(0, "value", e.target.value),
    };
    return kind === "long" ? (
      <TextArea {...common} maxLength={4000} />
    ) : (
      <Field
        {...common}
        unit={unit && unitName(unit)}
        type={kind === "url" ? "url" : "text"}
        inputMode={kind === "number" ? "decimal" : kind === "whole" ? "numeric" : undefined}
        maxLength={kind === "url" ? 2000 : 400}
        autoComplete="off"
      />
    );
  }
  const list = shape.is === "list";
  return (
    <div className="s-parts-form">
      {hint && <p className="a-note">{hint}</p>}
      {rows.map((row, i) => (
        <div key={i} className={list ? "s-row s-row-list" : "s-row"}>
          {Object.entries(shape.parts).map(([key, part], n) => {
            const common = {
              id: i === 0 && n === 0 ? id : `${id}-${i}-${key}`,
              label: parts[key] ?? key,
              value: row[key] ?? "",
              onChange: (e: { target: { value: string } }) => put(i, key, e.target.value),
            };
            return part.kind === "long" ? (
              <TextArea key={key} {...common} maxLength={2000} />
            ) : (
              <Field
                key={key}
                {...common}
                unit={part.unit && unitName(part.unit)}
                type={part.kind === "url" ? "url" : part.kind === "email" ? "email" : "text"}
                inputMode={part.kind === "number" ? "decimal" : part.kind === "whole" ? "numeric" : undefined}
                maxLength={part.kind === "url" ? 2000 : 400}
                autoComplete="off"
              />
            );
          })}
          {list && rows.length > 1 && (
            <button
              type="button"
              className="s-remove"
              aria-label={t.removeRow}
              title={t.removeRow}
              onClick={() => set(rows.filter((_, n) => n !== i))}
            >
              <Icon name="close" size={20} />
            </button>
          )}
        </div>
      ))}
      {error && <p className="a-hint a-hint-bad">{error}</p>}
      {list && isFilled({ rows, words: "", doc: 0, page: "" }) && rows.length < 50 && (
        <Button icon="plus" kind="quiet" onClick={() => set([...rows, {}])}>
          {t.addRow}
        </Button>
      )}
    </div>
  );
}
