import type { Assessment, BatteryModel, Decision, Evidence, NewDecision, Part } from "@/api/types";
import { text } from "@/text";
import {
  Caliper,
  Columns,
  Frame,
  Head,
  HealthChip,
  isPhoto,
  Panel,
  percentOf,
  Photos,
  plusMinus,
  stateOf,
  TopBar,
  type Who,
  type Save,
} from "@/ui";
import { Link } from "@/ui/link";
import { amount, longDay, monthYear, percent, withUnit } from "@/ui/format";
import { healthPoints, testedBy, valid, valueOf, whereText } from "./battery-facts";
import { DecideForm } from "./DecideForm";
import { HowSure } from "./HowSure";
import { Boxes, BoxKey } from "./OutcomeBox";

export type DecideData = {
  who: Who;
  now: string;
  part: Part;
  model: BatteryModel | null;
  tests: Evidence[];
  results: Assessment[];
  /** GET /parts/{id}/precedents */
  alike: Decision[];
  /** Saves the decision: POST /parts/{id}/decisions */
  save: Save<[NewDecision], Decision>;
};
const t = text.decide;

/** A person decides. AERIS shows the facts and remembers the reason. */
export function DecideScreen({ who, now, part, model, tests, results, alike, save }: DecideData) {
  const left = percentOf(part.health);
  const newest = valid(tests);
  const capacity = newest.find((x) => x.kind === "CAPACITY_TEST");
  const resistance = newest.filter((x) => valueOf(x, "PACK_RESISTANCE"));
  const latest = valueOf(resistance[0], "PACK_RESISTANCE");
  const first = valueOf(resistance[resistance.length - 1], "PACK_RESISTANCE");
  const inspection = newest.find((x) => x.kind === "INSPECTION");
  const photos = inspection?.files.filter(isPhoto) ?? [];
  const cycles = part.health?.cycles;
  const points = healthPoints(results)
    .sort((a, b) => a.on.localeCompare(b.on))
    .slice(-4);
  const facts: { name: string; value: string; note?: string; more?: React.ReactNode }[] = [
    left == null
      ? {
          name: text.health.left,
          value: text.health.none,
          note: part.health?.reasons.map((r) => text.reasons[r]).join(". "),
        }
      : {
          name: text.health.left,
          value: `${percent(left)} ${plusMinus(part.health) ?? ""}`,
          note: capacity?.protocol
            ? t.measuredOn(
                longDay(capacity.observedAt, now),
                `${capacity.protocol.code} ${capacity.protocol.version}`,
              )
            : undefined,
        },
    ...(latest
      ? [
          {
            name: t.resistance,
            value:
              first && first !== latest && latest.value / first.value > 1.05
                ? text.listed(
                    withUnit(amount(latest.value, 0), "mΩ"),
                    t.resistanceTimes(latest.value / first.value),
                  )
                : withUnit(amount(latest.value, 0), "mΩ"),
            note: t.resistanceWhy,
          },
        ]
      : []),
    ...(cycles != null
      ? [
          {
            name: t.use,
            value: t.cycles(cycles),
            note: model?.expectedCycles ? t.expected(model.expectedCycles) : undefined,
          },
        ]
      : []),
    ...(inspection
      ? [
          {
            name: t.damage,
            value: inspection.note ?? text.sure.photo,
            note: t.checkedBy(testedBy(inspection, who.organisationId, "in a sentence"), photos.length),
            more: photos.length > 0 && (
              <div className="s-fact-photos">
                <Photos photos={photos} about={t.photos(part.code)} />
              </div>
            ),
          },
        ]
      : []),
    {
      name: t.place,
      value: whereText(part.where),
      note: part.where.state === "INSTALLED" ? t.takeOut : undefined,
    },
  ];
  return (
    <Frame active="work" who={who}>
      <TopBar
        path={[
          { label: text.places.work, href: "/" },
          { label: part.code, href: `/parts/${part.id}` },
          { label: text.actions.decide },
        ]}
      />
      <Head title={t.title(part.code)} lead={t.lead} />
      <Columns main={0.75}>
        <div>
          <Panel title={t.facts} right={<HealthChip health={part.health} />}>
            <Caliper health={part.health} small />
            <dl className="a-lines s-facts">
              {facts.map((f) => (
                <div key={f.name}>
                  <dt className="a-note">{f.name}</dt>
                  <dd>
                    <strong>{f.value}</strong>
                    {f.note && <span className="a-note">{f.note}</span>}
                    {f.more}
                  </dd>
                </div>
              ))}
              {points.length > 1 && (
                <div>
                  <dt className="a-note">{t.earlier}</dt>
                  <dd>
                    <ol className="s-earlier">
                      {points.map((p) => (
                        <li key={p.on} className={`a-${stateOf(p.percent)}`}>
                          <span aria-hidden="true">
                            <span style={{ height: `${Math.min(100, p.percent)}%` }} />
                          </span>
                          <strong>{percent(p.percent)}</strong>
                          <small>{monthYear(p.on)}</small>
                        </li>
                      ))}
                    </ol>
                  </dd>
                </div>
              )}
            </dl>
          </Panel>
          <Alike {...{ alike, left, now }} />
          <HowSure {...{ part, tests, now }} organisationId={who.organisationId} short />
        </div>
        <Panel>
          <DecideForm save={save} assessmentId={part.health?.assessmentId ?? null} />
        </Panel>
      </Columns>
    </Frame>
  );
}

/** What became of earlier decisions about such batteries. It suggests nothing. */
function Alike({ alike, left, now }: Pick<DecideData, "alike" | "now"> & { left: number | null }) {
  /** What went wrong teaches the most. */
  const wrong = alike.flatMap((d) => {
    const last = d.outcomes[d.outcomes.length - 1];
    return last?.note && ["WORSE", "FAILED_IN_USE"].includes(last.outcome) ? [{ ...d, last }] : [];
  });
  return (
    <Panel title={t.alike}>
      {left == null ? (
        <p className="a-soft">{t.alikeNoResult}</p>
      ) : alike.length === 0 ? (
        <p className="a-soft">{t.alikeNone}</p>
      ) : (
        <>
          <p className="a-soft s-alike">
            {t.alikeWhat(Math.max(0, Math.round(left - 5)), Math.min(100, Math.round(left + 5)))}
          </p>
          <BoxKey />
          <Boxes decisions={alike} />
          {wrong.slice(0, 3).map((d) => (
            <p className="s-said" key={d.id}>
              {text.quoted(d.last.note!)}{" "}
              <Link className="a-note" href={`/decisions/${d.id}`}>
                {text.listed(d.part.code, longDay(d.last.recordedAt, now))}
              </Link>
            </p>
          ))}
        </>
      )}
    </Panel>
  );
}
