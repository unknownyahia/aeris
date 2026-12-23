"use client";
import { useRef, useState } from "react";
import type { Evidence, Health, Part, Source } from "@/api/types";
import { text } from "@/text";
import {
  Began,
  Button,
  ButtonLink,
  Choice,
  Field,
  FileField,
  percentOf,
  PhonePage,
  useClock,
  useFiles,
  useSend,
  useTyped,
  type KeptFile,
  type Who,
} from "@/ui";
import { fromDayAndTime, longDay, measured, percent } from "@/ui/format";
import { cyclesBefore } from "./number-facts";
import { has } from "./pages";
import { checkTest, number, type ProtocolBody, type Typed } from "./test-check";
import { WaitingScreen } from "./WaitingScreen";
import { When } from "./When";

export type AddTestData = {
  now: string;
  who: Pick<Who, "organisationId" | "personId">;
  part: Pick<Part, "id" | "code" | "electronicsChanges">;
  ratedCapacityAh: number;
  /** The battery testers of the organisation, the usual one first. */
  devices: Pick<Source, "id" | "name" | "calibratedUntil">[];
  protocol: { code: string; version: string; body: ProtocolBody };
  /** No expert has signed the protocol yet, so the test is stored and counts later. */
  draft?: boolean;
  last: Health | null;
  /** The values of the last test of this battery. They stand grey in the fields, as an example. */
  before?: Evidence["values"];
};
/** The stored test, and the health that AERIS calculated from it. */
export type SavedTest = { evidence: Evidence; health: Health | null };
const t = text.test;
const units: Record<string, string> = {
  DISCHARGE_CAPACITY: "Ah",
  DISCHARGE_ENERGY: "Wh",
  DISCHARGE_CURRENT: "A",
  CUTOFF_VOLTAGE: "V",
  TEMPERATURE_START: "degC",
  TEMPERATURE_MAX: "degC",
  CYCLE_COUNT: "cycles",
};

/** One battery test on the phone. AERIS says at once whether the numbers can be right. */
export function AddTestScreen({
  now,
  who,
  part,
  ratedCapacityAh,
  devices,
  protocol,
  draft,
  last,
  before: example = [],
}: AddTestData) {
  const { organisationId } = who;
  const [source, setSource] = useState(devices[0]);
  const [choosing, setChoosing] = useState(false);
  /** Empty means now. */
  const [when, setWhen] = useState("");
  const [typed, setTyped] = useState<Typed>({});
  const files = useFiles(organisationId);
  const [touched, setTouched] = useState(false);
  const [arrives, setArrives] = useState(false);
  const { send, busy, waits, trouble, setTrouble } = useSend<SavedTest>(organisationId);
  const time = useClock(now);
  /** The moment of the first try, so the second try is the same test. */
  const began = useRef({ typed, when, at: "" });
  const [saved, setSaved] = useState<SavedTest | null>(null);
  const draftOf = useTyped<{ source: string; when: string; typed: Typed; files: KeptFile[] }>(
    `test ${who.personId} ${part.id}`,
    { source: source.id, when, typed, files: files.kept },
    !Object.values(typed).some(Boolean) && !files.list.length,
    (kept) => {
      setSource(devices.find((d) => d.id === kept.source) ?? devices[0]);
      setWhen(kept.when);
      setTyped(kept.typed);
      files.bring(kept.files);
    },
  );
  const before =
    last?.capacityAh != null
      ? { capacityAh: last.capacityAh, uncertaintyAh: last.capacityUncertaintyAh ?? 0 }
      : null;
  const check = checkTest(typed, protocol.body, ratedCapacityAh, before);
  const fields = Object.keys(t.values).filter(
    (f) => f === "UNCERTAINTY" || protocol.body.requires.includes(f) || protocol.body.asksFor?.includes(f),
  );
  /** New electronics count from zero. */
  const earlier = cyclesBefore(part.electronicsChanges, when ? fromDayAndTime(when) : now);
  const calibrated = source.calibratedUntil != null && source.calibratedUntil >= now.slice(0, 10);
  const shown = touched || typed.DISCHARGE_CAPACITY;
  const exampleOf = (field: string) => {
    const value = example.find(
      (v) => v.property === (field === "UNCERTAINTY" ? "DISCHARGE_CAPACITY" : field),
    );
    const found = field === "UNCERTAINTY" ? value?.uncertainty : value?.value;
    return found == null ? undefined : `${found}`;
  };

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (!check.ok) return document.getElementById(check.field ?? "")?.focus();
    if (!began.current.at || began.current.typed !== typed || began.current.when !== when)
      began.current = { typed, when, at: when ? fromDayAndTime(when) : time() };
    setArrives(true);
    const enclosed = await files.enclosed();
    setArrives(false);
    if (!enclosed) return setTrouble({ field: "files", says: text.files.notReady });
    const parcel = {
      ...{ about: draftOf.name, typed: draftOf.value },
      kind: "test" as const,
      icon: "bench" as const,
      title: t.short(
        part.code,
        measured(number(typed.DISCHARGE_CAPACITY) ?? 0, number(typed.UNCERTAINTY)).value,
      ),
      page: `/parts/${part.id}/test`,
      to: { part: part.id },
      content: {
        kind: "CAPACITY_TEST",
        place: "ON_BENCH",
        observedAt: began.current.at,
        sourceId: source.id,
        protocol: { code: protocol.code, version: protocol.version },
        values: fields
          .filter((f) => f !== "UNCERTAINTY" && number(typed[f]) != null)
          .map((f) => ({
            property: f,
            value: number(typed[f])!,
            unit: units[f],
            ...(f === "DISCHARGE_CAPACITY" ? { uncertainty: number(typed.UNCERTAINTY)! } : {}),
          })),
      },
      files: enclosed,
    };
    const answer = await send(parcel, draftOf);
    if (answer) setSaved(answer.value);
  }

  if (waits) return <WaitingScreen />;
  if (saved) {
    const { evidence, health } = saved;
    const left = percentOf(health);
    const value = evidence.values.find((v) => v.property === "DISCHARGE_CAPACITY");
    const next = new Date(Date.parse(evidence.observedAt) + 180 * 86_400_000).toISOString();
    return (
      <PhonePage
        title={t.title}
        about={part.code}
        back={`/parts/${part.id}`}
        actions={
          <>
            {has("scan") ? (
              <ButtonLink kind="main" icon="scan" wide href="/scan">
                {t.scanNext}
              </ButtonLink>
            ) : (
              <ButtonLink kind="main" wide href={`/parts/${part.id}`}>
                {t.seeBattery}
              </ButtonLink>
            )}
            {has("correct") && (
              <ButtonLink wide href={`/parts/${part.id}/tests/${evidence.id}/correct`}>
                {t.correct}
              </ButtonLink>
            )}
          </>
        }
      >
        <div role="status">
          {left != null && <p className="a-result s-result-phone">{percent(left)}</p>}
          <h2 className="a-subtitle" style={{ marginTop: "20px" }}>
            {t.saved(measured(value?.value ?? 0, value?.uncertainty ?? 0).both)}
          </h2>
          {left != null ? (
            <p className="a-lead" style={{ marginTop: "12px" }}>
              {t.nextOn(longDay(next))}
            </p>
          ) : (
            <>
              <p className="a-lead" style={{ marginTop: "12px" }}>
                {t.noResult}
              </p>
              <ul className="s-reasons">
                {health?.reasons.map((r) => (
                  <li key={r}>{text.reasons[r]}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      </PhonePage>
    );
  }
  return (
    <PhonePage
      title={t.title}
      about={t.about(part.code, `${protocol.code} ${protocol.version}`)}
      back={`/parts/${part.id}`}
    >
      <form id="test" className="s-test" onSubmit={submit} noValidate>
        <Began
          since={draftOf.since}
          now={now}
          onFresh={() => {
            draftOf.fresh();
            setTyped({});
            setWhen("");
            files.clear();
          }}
        />
        <div className="s-source">
          <p>
            <span className="a-note">{t.on}</span>
            <strong>{calibrated ? t.valid(source.name) : t.ended(source.name)}</strong>
          </p>
          {devices.length > 1 && (
            <Button aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
              {text.actions.change}
            </Button>
          )}
        </div>
        {choosing && (
          <Choice
            legend={t.on}
            name="device"
            value={source.id}
            onChoose={(id) => {
              setSource(devices.find((d) => d.id === id) ?? source);
              setChoosing(false);
            }}
            options={devices.map((d) => ({ value: d.id, label: d.name, about: "" }))}
          />
        )}
        <When value={when} onChange={setWhen} />
        {draft && <p className="a-note">{t.draft}</p>}
        <div className="a-two">
          {fields.map((f) => (
            <Field
              key={f}
              id={f}
              label={t.values[f][0]}
              hint={f === "CYCLE_COUNT" && earlier ? t.counter(earlier) : undefined}
              unit={t.values[f][1] || undefined}
              inputMode="decimal"
              autoComplete="off"
              placeholder={exampleOf(f)}
              value={typed[f] ?? ""}
              onChange={(e) => setTyped({ ...typed, [f]: e.target.value })}
              aria-invalid={shown && check.field === f ? true : undefined}
            />
          ))}
        </div>
        <FileField id="files" files={files} label={t.proof} along />
      </form>
      <div className="a-phone-end s-test-end">
        <div className={`s-says a-${trouble ? "weak" : shown ? check.tone : "none"}`} role="status">
          <strong>{trouble?.says ?? (shown ? check.says : t.says.empty)}</strong>
          {!trouble && check.percent != null && check.percent < 200 && (
            <span className="a-count">{percent(check.percent)}</span>
          )}
        </div>
        <Button type="submit" form="test" kind="main" wide busy={busy || arrives}>
          {t.save}
        </Button>
      </div>
    </PhonePage>
  );
}
