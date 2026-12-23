import type { ReactNode } from "react";
import type { Assessment, BatteryModel, Evidence, HealthReason, Part, Protocol, Source } from "@/api/types";
import { text } from "@/text";
import {
  Chip,
  Columns,
  fileAddress,
  Frame,
  HealthChip,
  Icon,
  Message,
  Panel,
  percentOf,
  Source as Basis,
  Table,
  TopBar,
  type Who,
} from "@/ui";
import { Link } from "@/ui/link";
import { amount, clock, longDay, measured, percent, tolerance } from "@/ui/format";
import { testedBy, unit, valueOf } from "./battery-facts";

export type ResultData = {
  who: Who;
  now: string;
  part: Pick<Part, "id" | "code" | "type">;
  model: BatteryModel | null;
  /** GET /assessments/{id} */
  result: Assessment;
  /** The test behind it: GET /evidence/{id} */
  test: Evidence;
  protocol: Protocol | null;
  /** Only when the device belongs to the own organisation. */
  device: Source | null;
  /** GET /parts/{id}/assessments */
  results: Assessment[];
};
const t = text.result;
type Body = {
  dischargeRate?: number;
  dischargeRateTolerance?: number;
  startTemperatureC?: { minimum: number; maximum: number };
};
/** 82.9 stays 82.9 here: whoever wants to check it needs every digit. */
const exact = (value: number) => amount(value, 1);

/** One number, and everything it came from, so that anybody can work it out again. */
export function ResultScreen({ who, now, part, model, result, test, protocol, device, results }: ResultData) {
  const { health } = result;
  const left = percentOf(health);
  const base = `/parts/${part.id}`;
  const day = longDay(test.observedAt);
  const tester = testedBy(test, who.organisationId, "in a sentence");
  const rated = health.ratedCapacityAh;
  const off = health.capacityUncertaintyAh;
  const ah = health.capacityAh == null ? null : measured(health.capacityAh, off);
  return (
    <Frame active="parts" who={who}>
      <TopBar
        path={[
          { label: text.places.parts, href: "/parts" },
          { label: part.code, href: base },
          { label: t.path(longDay(test.observedAt, now)) },
        ]}
      />
      <section className="a-field" aria-labelledby="result">
        <h1 id="result" className="a-title">
          {left == null ? t.noNumber : t.title(`${exact(left)}%`)}
        </h1>
        <p className="a-lead" style={{ marginTop: "10px" }}>
          {t.tested(part.code, day, tester)}
        </p>
        {(result.withdrawn || result.replacedBy) && (
          <div style={{ marginTop: "22px" }}>
            {result.withdrawn ? (
              <Message tone="weak" title={t.withdrawn}>
                {test.withdrawn?.reason ?? t.withdrawnWhat}
              </Message>
            ) : (
              <Message tone="worn" title={t.replaced}>
                {t.replacedWhat} <Link href={`${base}/results/${result.replacedBy}`}>{t.toNew}</Link>.
              </Message>
            )}
          </div>
        )}
        <div className="s-formula">
          <Term
            name={t.measured}
            value={ah?.value ?? null}
            unit="Ah"
            note={ah?.exact == null ? t.unknown : tolerance(ah.exact)}
          >
            <a href="#values">{day}</a>
          </Term>
          <span className="s-sign-of">÷</span>
          <Term name={t.rated} value={rated == null ? null : amount(rated)} unit="Ah" note={t.exact}>
            <Link href={`/models/${part.type.id}`}>{part.type.code}</Link>
          </Term>
          <span className="s-sign-of">=</span>
          <Term
            name={t.leaves}
            value={left == null ? null : exact(left)}
            unit="%"
            none={t.noResult}
            note={left == null ? undefined : t.points(exact(health.uncertaintyPercent ?? 0))}
          >
            {left != null && <HealthChip health={health} large />}
          </Term>
        </div>
        {left != null && off != null && rated != null && (
          <p className="a-lead">
            {t.range(ah?.exact ?? "", amount(rated), exact(health.uncertaintyPercent ?? 0))}
          </p>
        )}
      </section>
      <Columns>
        <div>
          <Panel title={t.needs}>
            <p className="a-note" style={{ marginBottom: "14px" }}>
              {t.needsWhat}
            </p>
            <Conditions {...{ result, test, model, protocol, device }} />
          </Panel>
          <div id="values" className="s-anchor">
            <Panel title={t.values}>
              <Table
                label={t.values}
                columns={[
                  { label: t.head.what },
                  { label: t.head.value, width: "24%" },
                  { label: t.head.exact, width: "22%", extra: true },
                  { label: t.head.kind, width: "22%", extra: true },
                ]}
              >
                {test.values.map((v) => (
                  <tr key={v.property}>
                    <td>{text.properties[v.property] ?? v.property}</td>
                    <td className="a-number" style={{ whiteSpace: "nowrap" }}>
                      <bdi dir="ltr">
                        <strong>{amount(v.value)}</strong> {unit(v.unit)}
                      </bdi>
                    </td>
                    <td className="a-extra a-number a-soft">
                      {v.uncertainty != null && tolerance(amount(v.uncertainty))}
                    </td>
                    <td className="a-extra">
                      <Basis basis={test.basis} />
                    </td>
                  </tr>
                ))}
              </Table>
              {test.files
                .filter((f) => f.state === "CLEAN")
                .map((f) => (
                  <p key={f.id} style={{ paddingBlock: "10px 4px" }}>
                    <a className="a-link" href={fileAddress(f.id)}>
                      <Icon name="file" size={17} />
                      {f.name}
                    </a>
                  </p>
                ))}
            </Panel>
          </div>
        </div>
        <aside>
          <Panel title={t.method}>
            <p>{t.methodWhat}</p>
            <p style={{ marginTop: "12px" }}>{t.methodNot}</p>
            <p className="a-note" style={{ marginBlock: "16px 8px" }}>
              {t.calculated(
                `${result.method} ${result.methodVersion}`,
                longDay(health.assessedAt),
                clock(health.assessedAt),
              )}
            </p>
          </Panel>
          <Panel title={t.all}>
            <ul className="a-lines">
              {results.map((r) => {
                const here = r.id === result.id;
                const gone = r.withdrawn || r.replacedBy;
                const percents = percentOf(r.health);
                const number = percents == null ? t.none : percent(percents);
                const on = longDay(r.health.measuredAt ?? r.health.assessedAt, now);
                return (
                  <li key={r.id} className="a-line" style={{ justifyContent: "space-between" }}>
                    {here ? <strong>{on}</strong> : <Link href={`${base}/results/${r.id}`}>{on}</Link>}
                    <span className="a-number">
                      {gone ? <s>{number}</s> : number}
                      {(here || gone) && <span className="a-note"> {here ? t.shown : t.gone}</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </aside>
      </Columns>
    </Frame>
  );
}

/** One term of the formula, as large as the thing it stands for. */
function Term(p: {
  name: string;
  value: string | null;
  unit: string;
  none?: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className="s-term">
      <p className="a-soft">{p.name}</p>
      {p.value == null ? (
        <p className="s-term-none">{p.none ?? t.unknown}</p>
      ) : (
        <p className="s-term-value">
          {p.value}
          <small>{p.unit}</small>
        </p>
      )}
      {p.note && <p className="a-soft a-number">{p.note}</p>}
      <div className="s-term-from">{p.children}</div>
    </div>
  );
}

/** Every condition of the method (docs/how-it-works.md, "How the health of a battery is calculated"), and what met it. */
function Conditions({
  result,
  test,
  model,
  protocol,
  device,
}: Pick<ResultData, "result" | "test" | "model" | "protocol" | "device">) {
  const missing = new Set<HealthReason>(result.health.reasons);
  const source = model?.sources.find((s) => s.field === "ratedCapacityAh");
  const body = (protocol?.body ?? {}) as Body;
  const start = valueOf(test, "TEMPERATURE_START");
  const current = valueOf(test, "DISCHARGE_CURRENT");
  const rated = result.health.ratedCapacityAh;
  const off = result.health.capacityUncertaintyAh;
  const simulated = test.basis === "SIMULATED";
  const conditions: { name: string; broken: HealthReason[]; what: ReactNode }[] = [
    {
      name: t.capacity,
      broken: ["NO_MEASURED_CAPACITY", "SIMULATED_ONLY"],
      what: simulated ? (
        <>
          <Basis basis="SIMULATED" /> {t.simulatedWhat}
        </>
      ) : (
        t.capacityWhat
      ),
    },
    {
      name: t.new,
      broken: ["RATED_CAPACITY_MISSING"],
      what: rated != null && source && (
        <>
          {t.newWhat(amount(rated), source.document)} {text.quoted(source.statedAs)}
          {source.url && (
            <>
              {" "}
              <a href={source.url} rel="noreferrer" target="_blank">
                {new URL(source.url).hostname}
              </a>
            </>
          )}
        </>
      ),
    },
    {
      name: t.protocol,
      broken: ["PROTOCOL_NOT_ACTIVE"],
      what: protocol?.reviewedBy && protocol.reviewedOn && (
        <>
          {t.protocolWhat(
            `${protocol.title} (${protocol.code} ${protocol.version})`,
            protocol.reviewedBy,
            longDay(protocol.reviewedOn),
          )}{" "}
          <Link href="/settings/protocols">{text.actions.open}</Link>
        </>
      ),
    },
    {
      name: t.calibrated,
      broken: ["SOURCE_NOT_CALIBRATED"],
      // The certificate of today says nothing about a day without one.
      what:
        device?.calibratedUntil && !missing.has("SOURCE_NOT_CALIBRATED")
          ? t.calibratedWhat(device.name, longDay(device.calibratedUntil))
          : `${text.listed(test.source.name, test.organisation.name)}.`,
    },
    {
      name: t.inside,
      broken: ["OUTSIDE_PROTOCOL"],
      what: (
        <>
          {start &&
            body.startTemperatureC &&
            t.start(
              amount(start.value),
              amount(body.startTemperatureC.minimum),
              amount(body.startTemperatureC.maximum),
            )}{" "}
          {current &&
            body.dischargeRate != null &&
            rated != null &&
            t.current(
              amount(current.value),
              // The same rule as in the backend: the tolerance is a share of the current.
              t.around(rated * body.dischargeRate, body.dischargeRateTolerance ?? 0),
            )}
        </>
      ),
    },
    {
      name: t.says,
      broken: ["NO_UNCERTAINTY"],
      what: off ? `${tolerance(measured(result.health.capacityAh ?? 0, off).exact!, "Ah")}.` : null,
    },
  ];
  return (
    <ul className="a-lines">
      {conditions.map((c) => {
        const wrong = c.broken.find((reason) => missing.has(reason));
        return (
          <li key={c.name} className="a-line-icon">
            <span style={{ color: `var(--${wrong ? "weak" : "good"})` }}>
              <Icon name={wrong ? "alert" : "check"} size={21} weight={2.6} />
            </span>
            <div>
              <p className="a-strong">
                {c.name}
                {wrong ? (
                  <>
                    {" "}
                    <Chip tone="weak">{t.isNotTrue}</Chip>
                  </>
                ) : (
                  <span className="a-only-read">: {t.isTrue}</span>
                )}
              </p>
              <p className="a-note">
                {wrong ? `${text.reasons[wrong]}. ` : ""}
                {c.what}
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
