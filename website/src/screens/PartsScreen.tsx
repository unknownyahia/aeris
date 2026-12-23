import { Link } from "@/ui/link";
import type { paths } from "@/api/schema";
import type { PartSummary } from "@/api/types";
import { text } from "@/text";
import {
  ButtonLink,
  Code,
  Columns,
  Empty,
  Frame,
  Head,
  HealthBar,
  Panel,
  percentOf,
  Table,
  type Who,
} from "@/ui";
import { amount, longDay, measured, shortDay } from "@/ui/format";
import { nextTest, whereText } from "./battery-facts";
import { has } from "./pages";
import { PartsRack } from "./PartsRack";

type Answer = paths["/parts"]["get"]["responses"]["200"]["content"]["application/json"];
export type PartsData = {
  who: Who;
  now: string;
  /** GET /parts?category=BATTERY&limit=200 */
  batteries: Answer;
  /** The last changed ones, for the table below the rack. */
  changed: PartSummary[];
};
const t = text.parts;

/** All batteries at a glance: every cell is one, filled to what is left. */
export function PartsScreen({ who, now, batteries, changed }: PartsData) {
  const { counts, items } = batteries;
  return (
    <Frame active="parts" who={who}>
      <Head title={t.title(counts.all, counts.all - counts.none)} lead={counts.all ? t.lead : undefined}>
        {has("import", who) && (
          <ButtonLink icon="upload" href="/parts/import">
            {t.load}
          </ButtonLink>
        )}
        {has("label", who) && counts.all > 0 && (
          <ButtonLink icon="print" href="/parts/labels">
            {t.labels}
          </ButtonLink>
        )}
        {has("addPart", who) && (
          <ButtonLink kind="main" icon="plus" href="/parts/new">
            {text.actions.addBattery}
          </ButtonLink>
        )}
      </Head>
      {counts.all === 0 ? (
        <Columns main={0}>
          <Panel>
            <Empty level={2} title={t.title(0, 0)}>
              {t.empty}
            </Empty>
          </Panel>
        </Columns>
      ) : (
        <>
          <PartsRack
            counts={counts}
            cells={items.map((p) => ({
              id: p.id,
              code: p.code,
              percent: percentOf(p.health),
              left:
                p.health?.capacityAh != null && p.health.ratedCapacityAh
                  ? t.isLeft(
                      measured(p.health.capacityAh, p.health.capacityUncertaintyAh).value,
                      amount(p.health.ratedCapacityAh),
                    )
                  : t.unknown,
              where: whereText(p.where),
            }))}
          />
          <Columns main={0}>
            <Panel
              title={t.changed}
              right={has("allParts", who) && <Link href="/parts/all">{t.asTable}</Link>}
            >
              <Table
                label={t.changed}
                columns={[
                  { label: t.head.battery, width: "13%" },
                  { label: t.head.serial, width: "14%", extra: true },
                  { label: t.head.left, width: "22%" },
                  { label: t.head.where },
                  { label: t.head.tested, width: "12%", extra: true },
                  { label: t.head.next, width: "12%", extra: true },
                ]}
              >
                {changed.map((p) => {
                  const due = nextTest(p.nextTestDue, now);
                  return (
                    <tr key={p.id}>
                      <th scope="row">
                        <Code href={`/parts/${p.id}`}>{p.code}</Code>
                      </th>
                      <td className="a-extra">{p.serialNumber && <Code plain>{p.serialNumber}</Code>}</td>
                      <td>
                        <HealthBar health={p.health} width={104} />
                      </td>
                      <td>
                        {whereText(p.where)}
                        {p.where.since && (
                          <span className="a-soft">, {text.battery.since(longDay(p.where.since, now))}</span>
                        )}
                      </td>
                      <td className="a-extra a-number">
                        {p.lastTestAt ? shortDay(p.lastTestAt, now) : text.fleet.never}
                      </td>
                      <td className="a-extra a-number">
                        {p.openWork > 0 && percentOf(p.health) != null
                          ? t.decideFirst
                          : due
                            ? shortDay(due, now)
                            : t.now}
                      </td>
                    </tr>
                  );
                })}
              </Table>
            </Panel>
          </Columns>
        </>
      )}
    </Frame>
  );
}
