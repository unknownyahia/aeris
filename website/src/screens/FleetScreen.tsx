import { Link } from "@/ui/link";
import type { paths } from "@/api/schema";
import type { DroneSummary, Fleet, Permission } from "@/api/types";
import { text } from "@/text";
import {
  Button,
  ButtonLink,
  Chip,
  Code,
  Columns,
  Empty,
  Frame,
  Head,
  HealthBar,
  Icon,
  Panel,
  Slots,
  type State,
  Table,
  Tally,
  type Who,
} from "@/ui";
import { shortDay } from "@/ui/format";

type Asked = paths["/drones"]["get"];
type Answer = Asked["responses"]["200"]["content"]["application/json"];
export type FleetFilter = {
  fleet?: string;
  health?: NonNullable<NonNullable<Asked["parameters"]["query"]>["health"]>;
  /** "yes": only drones with something to do. */
  todo?: string;
  search?: string;
};
export type FleetData = {
  who: Who;
  now: string;
  may: Permission[];
  list: Answer;
  fleets: Fleet[];
  /** What the address of the page says, so a filtered list can be shared. */
  filter: FleetFilter;
  /** This is not the first page. */
  later?: boolean;
};
const t = text.fleet;
/** More fleets than this do not fit into one line of buttons. */
const buttons = 8;

/** What to do next with this drone. Somebody who may not do it gets to the battery, and not to a closed door. */
const todo = (drone: DroneSummary, may: Permission[]) => {
  const next = drone.nextWork;
  if (!next) return null;
  const part = next.partId ? `/parts/${next.partId}` : `/drones/${drone.id}`;
  if (next.kind === "TEST_DUE" && next.partId && may.includes("EVIDENCE_ADD")) {
    const before = drone.battery?.partId === next.partId && drone.battery.health?.measuredAt;
    return {
      tone: "worn" as const,
      label: before ? text.routes.TEST_AGAIN.name : text.actions.addTest,
      href: `${part}/test`,
    };
  }
  const weak = next.kind === "DECISION_NEEDED";
  if (weak && next.partId && may.includes("DECIDE"))
    return { tone: "weak" as const, label: text.actions.decide, href: `${part}/decide` };
  const out = next.kind === "TAKE_OUT";
  if (out && may.includes("PART_CHANGE"))
    return { tone: "weak" as const, label: text.work.TAKE_OUT.action, href: `/drones/${drone.id}/swap` };
  return {
    tone: weak || out ? ("weak" as const) : ("worn" as const),
    label: text.work[next.kind].short,
    href: part,
  };
};

/** All drones, a page at a time. What it shows stands in its address: without a program in the browser. */
export function FleetScreen({ who, now, may, list, fleets, filter, later }: FleetData) {
  const { counts } = list;
  const adds = may.includes("ASSET_ADD");
  const address = (change: FleetFilter & { after?: string }) => {
    const query = new URLSearchParams(
      Object.entries({ ...filter, ...change }).filter(([, v]) => v) as [string, string][],
    );
    return query.size ? `/fleet?${query}` : "/fleet";
  };
  const nothingYet = counts.all === 0 && !filter.fleet && !filter.search;
  const kind = (tone: State, health: NonNullable<FleetFilter["health"]>) => ({
    tone,
    count: counts[tone],
    label: t.counts[tone],
    dashed: tone === "none",
    current: filter.health === health,
    href: address({ health: filter.health === health ? undefined : health }),
  });
  const filled = fleets.filter((f) => f.drones > 0 || f.id === filter.fleet);
  const newDrone = address({ health: undefined, todo: undefined, search: undefined }).replace(
    "/fleet",
    "/drones/new",
  );
  return (
    <Frame active="fleet" who={who}>
      <Head title={t.title(counts.all, list.withWork)} />
      {counts.all > 0 && (
        <nav className="s-below-head" aria-label={t.left}>
          <Tally
            parts={[
              kind("good", "GOOD"),
              kind("worn", "WORN"),
              kind("weak", "WEAK"),
              kind("none", "NOT_ENOUGH_DATA"),
            ]}
          />
        </nav>
      )}
      <Columns main={0}>
        <Panel>
          {!nothingYet && (
            <div className="a-filters">
              <nav aria-label={t.show} className="a-actions">
                <Link
                  className="a-filter"
                  href={address({ fleet: undefined, todo: undefined, health: undefined, search: undefined })}
                  aria-current={Object.values(filter).some(Boolean) ? undefined : "true"}
                >
                  {t.all}
                </Link>
                {filled.length <= buttons &&
                  filled.map((f) => (
                    <Link
                      key={f.id}
                      className="a-filter"
                      href={address({ fleet: filter.fleet === f.id ? undefined : f.id })}
                      aria-current={filter.fleet === f.id ? "true" : undefined}
                    >
                      {f.name} {f.drones}
                    </Link>
                  ))}
                {(list.withWork > 0 || filter.todo) && (
                  <Link
                    className="a-filter"
                    href={address({ todo: filter.todo ? undefined : "yes" })}
                    aria-current={filter.todo ? "true" : undefined}
                  >
                    {t.withWork(list.withWork)}
                  </Link>
                )}
              </nav>
              <div className="a-actions">
                {filled.length > buttons && (
                  <form action="/fleet" className="s-choose-fleet">
                    <Kept filter={{ ...filter, fleet: undefined }} />
                    <label className="a-only-read" htmlFor="fleet">
                      {t.head.fleet}
                    </label>
                    <div className="a-input">
                      <select id="fleet" name="fleet" defaultValue={filter.fleet ?? ""}>
                        <option value="">{t.allFleets}</option>
                        {filled.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} {f.drones}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button type="submit">{t.show}</Button>
                  </form>
                )}
                <form action="/fleet" role="search">
                  <Kept filter={{ ...filter, search: undefined }} />
                  <label className="a-search">
                    <Icon name="search" size={18} />
                    <span className="a-only-read">{t.search}</span>
                    <input
                      type="search"
                      name="search"
                      defaultValue={filter.search}
                      placeholder={t.searchHint}
                      maxLength={100}
                    />
                  </label>
                </form>
                {adds && (
                  <ButtonLink icon="plus" href={newDrone}>
                    {text.actions.addDrone}
                  </ButtonLink>
                )}
              </div>
            </div>
          )}
          {nothingYet ? (
            <Empty
              level={2}
              title={t.title(0, 0)}
              actions={
                adds && (
                  <>
                    <ButtonLink kind="main" icon="plus" href="/drones/new">
                      {text.actions.addDrone}
                    </ButtonLink>
                    <ButtonLink icon="upload" href="/drones/load">
                      {t.load}
                    </ButtonLink>
                  </>
                )
              }
            >
              {adds ? t.empty : t.emptyRead}
            </Empty>
          ) : list.items.length === 0 ? (
            <Empty
              level={2}
              title={t.emptyFilter}
              actions={<ButtonLink href="/fleet">{t.showAll}</ButtonLink>}
            />
          ) : (
            <Table
              label={text.places.fleet}
              columns={[
                { label: t.head.drone, width: "10%" },
                { label: t.head.fleet, width: "12%", extra: true },
                { label: t.head.battery, width: "30%" },
                { label: t.head.tested, width: "9%", extra: true },
                { label: t.head.parts, width: "12%", extra: true },
                { label: t.head.todo, width: "11%" },
                { label: t.head.change, extra: true },
              ]}
            >
              {list.items.map((d) => {
                const work = todo(d, may);
                const tested = d.battery?.health?.measuredAt;
                return (
                  <tr key={d.id}>
                    <th scope="row">
                      <Code href={`/drones/${d.id}`}>{d.code}</Code>
                      {!d.inUse && <span className="a-note s-under">{t.out}</span>}
                    </th>
                    <td className="a-extra">{d.fleet?.name}</td>
                    <td>
                      {d.battery ? (
                        <span className="s-battery-cell">
                          <Code plain>{d.battery.code}</Code>
                          <HealthBar health={d.battery.health} width={96} />
                          {d.moreBatteries > 0 && (
                            <span className="a-note">{t.moreBatteries(d.moreBatteries)}</span>
                          )}
                        </span>
                      ) : (
                        <span className="a-note">{t.noBattery}</span>
                      )}
                    </td>
                    <td className="a-extra a-number">
                      {tested ? (
                        shortDay(tested, now)
                      ) : d.battery ? (
                        <span className="a-note">{t.never}</span>
                      ) : null}
                    </td>
                    <td className="a-extra">
                      {d.slotsFilled > 0 && (
                        <Slots
                          done={d.partsAssessed}
                          of={d.slotsFilled}
                          label={t.assessed(d.partsAssessed, d.slotsFilled)}
                        />
                      )}
                    </td>
                    <td>
                      {work ? (
                        <Link href={work.href}>
                          <Chip tone={work.tone}>{work.label}</Chip>
                        </Link>
                      ) : (
                        <span className="a-note">{t.nothing}</span>
                      )}
                    </td>
                    <td className="a-extra a-note">
                      {d.lastChange && text.listed(d.lastChange.text, shortDay(d.lastChange.at, now))}
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
          {(list.next || later) && (
            <div className="a-actions s-more">
              {list.next && (
                <ButtonLink icon="down" href={address({ after: list.next })}>
                  {t.more}
                </ButtonLink>
              )}
              {later && (
                <ButtonLink kind="quiet" href={address({})}>
                  {t.first}
                </ButtonLink>
              )}
            </div>
          )}
        </Panel>
      </Columns>
    </Frame>
  );
}

/** What the address says already, and still has to say after the form. */
function Kept({ filter }: { filter: FleetFilter }) {
  return Object.entries(filter).map(
    ([name, value]) => value && <input key={name} type="hidden" name={name} value={value} />,
  );
}
