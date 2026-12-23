import type { paths } from "@/api/schema";
import { text } from "@/text";
import {
  Code,
  Columns,
  Empty,
  ButtonLink,
  Frame,
  Head,
  HealthBar,
  Icon,
  Panel,
  percentOf,
  Table,
  TopBar,
  type Who,
} from "@/ui";
import { shortDay } from "@/ui/format";
import { Link } from "@/ui/link";
import { nextTest, whereText } from "./battery-facts";

type Asked = paths["/parts"]["get"];
export type PartsFilter = {
  category?: (typeof categories)[number];
  where?: NonNullable<NonNullable<Asked["parameters"]["query"]>["where"]>;
  search?: string;
};
export type AllPartsData = {
  who: Who;
  now: string;
  /** GET /parts?…&limit=50 */
  list: Asked["responses"]["200"]["content"]["application/json"];
  /** What the address of the page says, so a filtered list can be shared. */
  filter: PartsFilter;
  /** This is not the first page. */
  later?: boolean;
};
export const categories = ["BATTERY", "MOTOR"] as const;
export const places = ["INSTALLED", "IN_STOCK", "WITH_OTHER_ORGANISATION", "RETIRED"] as const;
const t = text.allParts;

/** Every part in one table, a page at a time. What it shows stands in its address. */
export function AllPartsScreen({ who, now, list, filter, later }: AllPartsData) {
  const address = (change: PartsFilter & { after?: string }) => {
    const query = new URLSearchParams(
      Object.entries({ ...filter, ...change }).filter(([, v]) => v) as [string, string][],
    );
    return query.size ? `/parts/all?${query}` : "/parts/all";
  };
  const toggle = <K extends "category" | "where">(
    name: K,
    value: NonNullable<PartsFilter[K]>,
    label: string,
  ) => (
    <Link
      key={value}
      className="a-filter"
      href={address({ [name]: filter[name] === value ? undefined : value })}
      aria-current={filter[name] === value ? "true" : undefined}
    >
      {label}
    </Link>
  );
  return (
    <Frame active="parts" who={who}>
      <TopBar path={[{ label: text.places.parts, href: "/parts" }, { label: t.name }]} />
      <Head title={t.title(list.counts.all, !!filter.search)} lead={t.lead} />
      <Columns main={0}>
        <Panel>
          <div className="a-filters">
            <nav aria-label={t.show} className="a-actions">
              <Link
                className="a-filter"
                href="/parts/all"
                aria-current={Object.values(filter).some(Boolean) ? undefined : "true"}
              >
                {t.all}
              </Link>
              {categories.map((c) => toggle("category", c, t.categories[c]))}
              {places.map((p) => toggle("where", p, t.where[p]))}
            </nav>
            <form action="/parts/all" role="search">
              {(["category", "where"] as const).map(
                (name) => filter[name] && <input key={name} type="hidden" name={name} value={filter[name]} />,
              )}
              <label className="a-search">
                <Icon name="search" size={18} />
                <span className="a-only-read">{text.fleet.search}</span>
                <input
                  type="search"
                  name="search"
                  defaultValue={filter.search}
                  placeholder={text.fleet.searchHint}
                  maxLength={100}
                />
              </label>
            </form>
          </div>
          {list.items.length === 0 ? (
            <Empty
              level={2}
              title={t.nothing}
              actions={<ButtonLink href="/parts/all">{text.fleet.showAll}</ButtonLink>}
            />
          ) : (
            <Table
              label={t.name}
              columns={[
                { label: t.head.part, width: "12%" },
                { label: text.parts.head.serial, width: "14%", extra: true },
                { label: t.head.model, width: "17%", extra: true },
                { label: text.parts.head.left, width: "20%" },
                { label: text.parts.head.where },
                { label: text.parts.head.tested, width: "10%", extra: true },
                { label: text.parts.head.next, width: "10%", extra: true },
              ]}
            >
              {list.items.map((part) => {
                const battery = part.category === "BATTERY";
                const due = nextTest(part.nextTestDue, now);
                return (
                  <tr key={part.id}>
                    <th scope="row">
                      <Code href={`/parts/${part.id}`}>{part.code}</Code>
                    </th>
                    <td className="a-extra">{part.serialNumber && <Code plain>{part.serialNumber}</Code>}</td>
                    <td className="a-extra">{part.typeName}</td>
                    <td>{battery && <HealthBar health={part.health} width={96} />}</td>
                    <td>{whereText(part.where)}</td>
                    <td className="a-extra a-number">
                      {part.lastTestAt
                        ? shortDay(part.lastTestAt, now)
                        : battery && <span className="a-note">{text.fleet.never}</span>}
                    </td>
                    <td className="a-extra a-number">
                      {battery &&
                        part.where.state !== "RETIRED" &&
                        (part.openWork > 0 && percentOf(part.health) != null
                          ? text.parts.decideFirst
                          : due
                            ? shortDay(due, now)
                            : text.parts.now)}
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
                  {text.fleet.first}
                </ButtonLink>
              )}
            </div>
          )}
        </Panel>
      </Columns>
    </Frame>
  );
}
