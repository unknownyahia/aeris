"use client";
import { useState, type FormEvent } from "react";
import type { Evidence, EvidenceInput, Health, Part, Source } from "@/api/types";
import { text } from "@/text";
import {
  Button,
  ButtonLink,
  Choice,
  Done,
  Field,
  Message,
  percentOf,
  PhonePage,
  SelectField,
  TextArea,
  useSave,
  type Save,
} from "@/ui";
import { amount, dayAndTime, longDay, percent } from "@/ui/format";
import { mainValue } from "./battery-facts";
import {
  fieldsOf,
  guessSlip,
  mainProperty,
  reasonOf,
  rightTest,
  typedFrom,
  type Slip,
} from "./correction-facts";
import type { SavedTest } from "./AddTestScreen";
import { cyclesBefore } from "./number-facts";
import { checkTest, number, type ProtocolBody, type Typed } from "./test-check";
import { When } from "./When";

/** What is left at the old battery, and the same test at the right one. */
export type TakenBack = { evidence: Evidence; moved: Evidence | null; health: Health | null };
export type CorrectTestData = {
  part: Pick<Part, "id" | "code" | "electronicsChanges">;
  test: Evidence;
  now: string;
  /** Nothing when the model of the battery has none. */
  ratedCapacityAh: number | null;
  /** The device of the test first, then the other ones that can be meant. */
  devices: Pick<Source, "id" | "name">[];
  /** The protocol that the test followed. */
  protocol: ProtocolBody | null;
  /** POST /evidence/{id}/corrections */
  correct: Save<[reason: string, test: EvidenceInput], SavedTest>;
  /** POST /evidence/{id}/withdrawal */
  takeBack: Save<[reason: string, belongsTo: string], TakenBack>;
};
const t = text.correct;
type Wrong = { field: string; says: string };

/** Puts a wrong test right, or takes it away from the wrong battery. The wrong one stays readable. */
export function CorrectTestScreen(data: CorrectTestData) {
  const { part, test, now, ratedCapacityAh, devices, protocol, correct, takeBack } = data;
  const before = typedFrom(test);
  const fields = fieldsOf(test, protocol);
  const main = mainProperty[test.kind];
  const [way, setWay] = useState<"value" | "away">("value");
  const [typed, setTyped] = useState<Typed>(before);
  const [note, setNote] = useState(test.note ?? "");
  const start = dayAndTime(test.observedAt);
  const [when, setWhen] = useState(start);
  const [sourceId, setSource] = useState(test.source.id);
  /** Empty: AERIS guesses it from what has changed. */
  const [chosen, setChosen] = useState<Slip | "">("");
  const [away, setAway] = useState("");
  const [more, setMore] = useState("");
  const [belongsTo, setBelongsTo] = useState("");
  const [wrong, setWrong] = useState<Wrong | null>(null);
  const [saved, setSaved] = useState<SavedTest | null>(null);
  const [gone, setGone] = useState<TakenBack | null>(null);
  const correcting = useSave(correct);
  const taking = useSave(takeBack);

  const moved = { day: when !== start, device: sourceId !== test.source.id };
  const changed =
    moved.day ||
    moved.device ||
    note.trim() !== (test.note ?? "").trim() ||
    fields.some((f) => number(typed[f]) !== number(before[f]));
  const slip = chosen || guessSlip(before, typed, moved);
  const earlier = cyclesBefore(part.electronicsChanges, test.observedAt);
  const back = `/parts/${part.id}`;
  const old = mainValue(test);

  const say = (field: string, says: string) => {
    setWrong({ field, says });
    document.getElementById(field)?.focus();
  };
  const at = (field: string) => (wrong?.field === field ? wrong.says : undefined);
  const clear = () => {
    setWrong(null);
    correcting.setTrouble(null);
    taking.setTrouble(null);
  };
  /** The API names a field as it stands in the test. The form has it under its own name. */
  const inForm = (field: string) =>
    ({ "evidence.observedAt": "when", "evidence.sourceId": "sourceId", "evidence.note": "note" })[field] ??
    field.replace(/^evidence\.values\.(\w+)\.uncertainty$/, "UNCERTAINTY").replace(/^evidence\.values\./, "");

  async function save(event: FormEvent) {
    event.preventDefault();
    clear();
    if (way === "away") {
      if (!away) return say("away", t.whyMissing);
      if (away === "other" && more.trim().length < 3) return say("more", t.moreMissing);
      const first = away === "other" ? "" : t.aways[away as keyof typeof t.aways];
      const answer = await taking.send(reasonOf(first, more), belongsTo.trim());
      if (answer) setGone(answer.value);
      return;
    }
    if (!changed) return say(fields[0] ?? "note", t.same);
    for (const f of fields)
      if ((typed[f] ?? "").trim() && number(typed[f]) == null) return say(f, t.noNumber);
    if (test.kind === "CAPACITY_TEST" && protocol && ratedCapacityAh) {
      const check = checkTest(typed, protocol, ratedCapacityAh, null);
      if (!check.ok) return say(check.field ?? fields[0], check.says);
    } else if (main && number(typed[main]) == null) return say(main, t.noNumber);
    if (!when) return say("when", t.whenMissing);
    if (test.kind === "INSPECTION" && !note.trim() && !test.files.length) return say("note", t.noteMissing);
    if (!slip) return say("slip", t.whyMissing);
    if (slip === "other" && more.trim().length < 3) return say("more", t.moreMissing);
    const reason = reasonOf(slip === "other" ? "" : t.slips[slip], more);
    const right = rightTest(test, typed, { when: moved.day ? when : "", sourceId, note: note.trim() });
    const answer = await correcting.send(reason, right);
    if (answer) setSaved(answer.value);
  }

  if (gone)
    return (
      <PhonePage
        title={t.title}
        about={part.code}
        back={back}
        actions={
          <>
            {gone.moved && (
              <ButtonLink kind="main" wide href={`/parts/${gone.moved.partId}`}>
                {t.open(gone.evidence.withdrawn?.movedTo?.code ?? belongsTo)}
              </ButtonLink>
            )}
            <ButtonLink kind={gone.moved ? "plain" : "main"} wide href={back}>
              {t.backTo(part.code)}
            </ButtonLink>
          </>
        }
      >
        <div role="status">
          <Done level={2} title={t.gone(part.code)}>
            {gone.moved ? t.movedTo(gone.evidence.withdrawn?.movedTo?.code ?? belongsTo) : t.goneWhat}
          </Done>
        </div>
      </PhonePage>
    );
  if (saved) {
    const left = test.kind === "CAPACITY_TEST" ? percentOf(saved.health) : null;
    const right = mainValue(saved.evidence);
    return (
      <PhonePage
        title={t.title}
        about={part.code}
        back={back}
        actions={
          <ButtonLink kind="main" wide href={back}>
            {t.backTo(part.code)}
          </ButtonLink>
        }
      >
        <div role="status">
          {left != null && <p className="a-result s-result-phone">{percent(left)}</p>}
          <h2 className="a-subtitle" style={{ marginTop: "20px" }}>
            {right ? t.saved(`${right.value} ${right.exact}`.trim()) : t.savedNote}
          </h2>
          <p className="a-lead" style={{ marginTop: "12px" }}>
            {old && <s>{old.value}</s>} {t.stays}
          </p>
        </div>
      </PhonePage>
    );
  }

  const trouble = correcting.trouble ?? taking.trouble;
  const placed = trouble?.field ? inForm(trouble.field) : null;
  const known = placed != null && [...fields, "when", "sourceId", "note", "belongsTo"].includes(placed);
  const error = (field: string) => at(field) ?? (placed === field ? trouble?.says : undefined);
  return (
    <PhonePage title={t.title} about={part.code} back={back}>
      <form id="correct" className="s-test" onSubmit={save} noValidate>
        <div className="s-source">
          <p>
            <span className="a-note">
              {t.of(longDay(test.observedAt, now), test.person?.name ?? test.source.name)}
            </span>
            <strong>
              {old ? `${old.value} ${old.exact}`.trim() : test.note || text.battery.kinds[test.kind]}
            </strong>
          </p>
        </div>
        <Choice
          legend={t.what}
          name="way"
          value={way}
          onChoose={(value) => {
            setWay(value as typeof way);
            clear();
          }}
          options={[
            { value: "value", label: t.value[0], about: t.value[1] },
            { value: "away", label: t.away[0], about: t.away[1] },
          ]}
        />
        {way === "value" ? (
          <>
            {fields.length > 0 && (
              <div className="a-two">
                {fields.map((f) => {
                  const is = number(typed[f]);
                  const was = number(before[f]);
                  const hint =
                    was != null && is !== was
                      ? t.was(amount(was))
                      : f === "CYCLE_COUNT" && earlier
                        ? text.test.counter(earlier)
                        : undefined;
                  const [label, unit] = text.test.values[f] ?? [f, ""];
                  return (
                    <Field
                      key={f}
                      id={f}
                      label={label}
                      unit={(f === "UNCERTAINTY" && main ? text.test.values[main]?.[1] : unit) || undefined}
                      inputMode="decimal"
                      autoComplete="off"
                      value={typed[f] ?? ""}
                      hint={hint}
                      error={error(f)}
                      onChange={(e) => {
                        setTyped({ ...typed, [f]: e.target.value });
                        clear();
                      }}
                    />
                  );
                })}
              </div>
            )}
            {(test.kind === "INSPECTION" || test.note) && (
              <TextArea
                id="note"
                label={text.remark.note}
                maxLength={4000}
                value={note}
                error={error("note")}
                onChange={(e) => {
                  setNote(e.target.value);
                  clear();
                }}
              />
            )}
            <When
              open={now}
              value={when}
              error={error("when")}
              hint={moved.day ? t.was(longDay(test.observedAt, now)) : undefined}
              onChange={(value) => {
                setWhen(value);
                clear();
              }}
            />
            {devices.length > 1 && (
              <SelectField
                id="sourceId"
                label={text.test.on}
                value={sourceId}
                hint={moved.device ? t.was(test.source.name) : undefined}
                error={error("sourceId")}
                onChange={(e) => {
                  setSource(e.target.value);
                  clear();
                }}
                options={devices.map((d) => ({ value: d.id, label: d.name }))}
              />
            )}
            <SelectField
              id="slip"
              label={t.why}
              value={slip}
              error={at("slip")}
              onChange={(e) => {
                setChosen(e.target.value as Slip | "");
                clear();
              }}
              options={[
                ...(slip ? [] : [{ value: "", label: t.choose }]),
                ...Object.entries(t.slips).map(([value, label]) => ({ value, label })),
              ]}
            />
          </>
        ) : (
          <>
            <SelectField
              id="away"
              label={t.why}
              value={away}
              error={at("away")}
              onChange={(e) => {
                setAway(e.target.value);
                clear();
              }}
              options={[
                ...(away ? [] : [{ value: "", label: t.choose }]),
                ...Object.entries(t.aways).map(([value, label]) => ({ value, label })),
              ]}
            />
            <Field
              id="belongsTo"
              label={t.belongsTo}
              hint={t.belongsToHint}
              maxLength={200}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="BAT-0143"
              value={belongsTo}
              error={error("belongsTo")}
              onChange={(e) => {
                setBelongsTo(e.target.value);
                clear();
              }}
            />
          </>
        )}
        <Field
          id="more"
          label={(way === "away" ? away : slip) === "other" ? t.moreNeeded : t.more}
          maxLength={900}
          value={more}
          error={at("more")}
          onChange={(e) => {
            setMore(e.target.value);
            clear();
          }}
        />
        {trouble && !known && <Message tone="weak" title={trouble.says} />}
        <p className="a-note">{t.nothingLost}</p>
      </form>
      <div className="a-phone-end s-test-end">
        <Button type="submit" form="correct" kind="main" wide busy={correcting.busy || taking.busy}>
          {way === "value" ? t.save : belongsTo.trim() ? t.move : t.takeAway}
        </Button>
      </div>
    </PhonePage>
  );
}
