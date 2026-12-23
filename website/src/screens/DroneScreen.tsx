import type { Drone, HistoryEntry, Integrity, Permission } from "@/api/types";
import { text } from "@/text";
import { InTheAir } from "@/twin/InTheAir";
import { Twin, type TwinPlace } from "@/twin/Twin";
import {
  ButtonLink,
  Code,
  Columns,
  Facts,
  Frame,
  HealthBar,
  Panel,
  percentOf,
  stateOf,
  TopBar,
  type Who,
} from "@/ui";
import { longDay, percent } from "@/ui/format";
import { Link } from "@/ui/link";
import { nextTest } from "./battery-facts";
import { DroneDrawing } from "./DroneDrawing";
import { Events } from "./HistoryScreen";
import { has } from "./pages";
import { packOf } from "./places";

export type DroneData = {
  who: Who;
  now: string;
  may: Permission[];
  drone: Drone;
  /** The newest entries. The whole list has its own page. */
  history: HistoryEntry[];
  integrity: Integrity;
};
const t = text.drone;
const madeUp = text.basis.SIMULATED.toLowerCase();

/** What the model in space needs to know about a place, and what it says about it. */
function placeOf(s: Drone["slots"][number], base: string, swap: boolean, now: string): TwinPlace {
  const left = percentOf(s.health);
  const says =
    left == null
      ? t.notAssessed
      : [text.health.read(percent(left), text.health[stateOf(left)]), s.health?.simulated && madeUp]
          .filter(Boolean)
          .join(", ");
  return {
    code: s.code,
    name: s.name,
    category: s.category,
    part: s.part && { code: s.part.code, href: `/parts/${s.part.id}` },
    health: s.part ? says : "",
    number: s.category !== "BATTERY" || !s.part ? null : left == null ? "?" : percent(left),
    simulated: left != null && s.health?.simulated === true,
    since: s.since && text.battery.since(longDay(s.since, now)),
    swap: swap ? `${base}/swap?slot=${s.code}` : null,
    pack: packOf(s),
  };
}

/** One drone: what is in it, and what happened to it. Its parts have health, the drone itself has none yet. */
export function DroneScreen({ who, now, may, drone, history, integrity }: DroneData) {
  const batteries = drone.slots.filter((s) => s.category === "BATTERY");
  const [battery] = batteries;
  const parts = drone.slots.filter((s) => s.part);
  const assessed = parts.filter((s) => percentOf(s.health) != null).length;
  const missing = parts.length - assessed;
  const noBattery = !batteries.some((s) => s.part);
  const base = `/drones/${drone.id}`;
  const mine = drone.owner.id === who.organisationId;
  const change = drone.inUse && may.includes("PART_CHANGE");
  const swap = change && has("swap", who);
  const due = nextTest(drone.nextTestDue, now);
  return (
    <Frame active="fleet" who={who}>
      <TopBar
        path={[
          { label: text.places.fleet, href: has("fleet", who) ? "/fleet" : undefined },
          { label: drone.code },
        ]}
      >
        {mine && (may.includes("ASSET_ADD") || may.includes("FLEETS")) && (
          <ButtonLink icon="edit" href={`${base}/edit`}>
            {text.actions.change}
          </ButtonLink>
        )}
        {change && has("maintenance", who) && (
          <ButtonLink icon="bench" href={`${base}/maintenance`}>
            {t.maintenance}
          </ButtonLink>
        )}
        {swap && battery && (
          <ButtonLink
            kind="main"
            icon={battery.part ? "swap" : "plus"}
            href={batteries.length > 1 ? `${base}/swap` : `${base}/swap?slot=${battery.code}`}
          >
            {batteries.length > 1 ? t.swapOne : battery.part ? t.swapBattery : t.putBattery}
          </ButtonLink>
        )}
      </TopBar>
      <section className="a-field" aria-labelledby="drone">
        <div className="s-drone">
          <div>
            <h1 id="drone" className="a-title s-loud">
              {drone.code}
            </h1>
            <p className="a-lead" style={{ marginBlock: "14px 34px" }}>
              {[[drone.model.maker, drone.model.name].filter(Boolean).join(" "), drone.fleet?.name]
                .filter(Boolean)
                .join(", ")}
              .
              <br />
              {!drone.inUse ? t.out : drone.openWork ? t.open(drone.openWork) : noBattery ? t.waits : t.ready}
            </p>
            <Facts
              facts={[
                { label: t.serial, value: <Code>{drone.serialNumber}</Code> },
                { label: t.registered, value: longDay(drone.createdAt) },
                ...(parts.length ? [{ label: t.assessed, value: t.ofAll(assessed, parts.length) }] : []),
                ...(noBattery ? [] : [{ label: t.nextTest, value: due ? longDay(due) : text.parts.now }]),
              ]}
            />
            {missing > 0 && (
              <p className="a-soft" style={{ marginTop: "26px" }}>
                {t.noNumber(missing)}
              </p>
            )}
            <InTheAir
              drone={drone.id}
              organisation={who.organisationId}
              person={who.personId}
              mayFly={mine && change && who.sample}
              preview={who.preview}
            />
          </div>
          <Twin code={drone.code} places={drone.slots.map((s) => placeOf(s, base, swap, now))}>
            <DroneDrawing
              code={drone.code}
              motors={drone.slots.filter((s) => s.category === "MOTOR").length}
              batteries={batteries.map(
                (s) => s.part && { left: percentOf(s.health), simulated: s.health?.simulated },
              )}
            />
          </Twin>
        </div>
      </section>
      <Columns main={1.9}>
        <Panel title={t.inside}>
          <ul className="a-lines">
            {drone.slots.map((s) => (
              <li className={swap ? "a-line s-slot" : "a-line s-slot s-slot-read"} key={s.code}>
                <div>
                  <p className="a-strong">{s.name}</p>
                  {s.since && <p className="a-note">{text.battery.sinceBig(longDay(s.since, now))}</p>}
                </div>
                {s.part ? (
                  <Code href={`/parts/${s.part.id}`}>{s.part.code}</Code>
                ) : (
                  <span className="a-soft">{t.empty}</span>
                )}
                <div>
                  {!s.part ? null : percentOf(s.health) == null ? (
                    <span className="a-soft">{t.notAssessed}</span>
                  ) : (
                    <HealthBar health={s.health} />
                  )}
                </div>
                {swap && (
                  <ButtonLink
                    icon={s.part ? "swap" : "plus"}
                    href={`${base}/swap?slot=${s.code}`}
                    aria-label={`${s.part ? text.actions.swap : t.putIn}: ${s.name}`}
                  >
                    {s.part ? text.actions.swap : t.putIn}
                  </ButtonLink>
                )}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel
          title={t.happened}
          right={
            <Link className="a-link a-note" href={`${base}/history`}>
              {text.history.all}
            </Link>
          }
        >
          <Events {...{ history, integrity, now, who }} kind="drone" />
        </Panel>
      </Columns>
    </Frame>
  );
}
