import type { Decision, Lesson, Permission, YearInNumbers } from "@/api/types";
import { text } from "@/text";
import {
  Code,
  Columns,
  Empty,
  Frame,
  Head,
  HealthBar,
  Icon,
  type IconName,
  Panel,
  Table,
  Tabs,
  type Who,
} from "@/ui";
import { Link } from "@/ui/link";
import { amount, daysBetween, longDay, shortDay } from "@/ui/format";
import { how, judged, moneyInTable, type How } from "./decision-facts";
import { Box, BoxKey } from "./OutcomeBox";
import { has } from "./pages";

export type ReportsData = {
  who: Who;
  now: string;
  may: Permission[];
  /** GET /reports/numbers?year=… */
  numbers: YearInNumbers;
  /** GET /decisions?year=…, the newest ones. A replaced decision is not counted. */
  decisions: Decision[];
  /** GET /lessons, the open ones first */
  lessons: Lesson[];
};
const t = text.reports;
/** So many boxes fit into a line that people can still count. */
const countable = 24;

/** What people decided, whether it was right, and what they learned from what was wrong. */
export function ReportsScreen({ who, now, may, numbers, decisions, lessons }: ReportsData) {
  const { year, firstYear, routes, tests } = numbers;
  const { all, well, judged: known, open } = judged(routes);
  const years = Array.from({ length: Math.min(6, year - (firstYear ?? year) + 1) }, (_, i) => year - i);
  const thisYear = Number(longDay(now).slice(-4));
  for (let y = year + 1; y <= thisYear; y++) years.unshift(y);
  const exports = (
    [
      ["passport", "battery", "/reports/passport"],
      ["tests", "report", `/reports/tests.csv?year=${year}`],
      ["authority", "seal", "/reports/authority"],
      ["decisions", "queue", `/reports/decisions.csv?year=${year}`],
    ] as [keyof typeof t.exports, IconName, string][]
  ).filter(([key]) => key === "decisions" || has("exports", who));
  const wrong = tests.corrected + tests.takenBack;
  return (
    <Frame active="reports" who={who}>
      <Head title={t.title(well, known)} lead={all ? t.lead(all, year, open) : undefined} />
      {years.length > 1 && (
        <Tabs
          label={t.year}
          tabs={years.map((y) => ({ label: String(y), href: `/reports?year=${y}`, active: y === year }))}
        />
      )}
      <Columns main={1.7}>
        <div>
          <Panel title={t.went}>
            {all === 0 ? (
              <Empty title={t.empty}>{t.emptyWhat}</Empty>
            ) : (
              <>
                <BoxKey />
                <ul className="a-lines">
                  {routes.map((r) => (
                    <li className="a-line" key={r.route}>
                      <span className="a-strong s-route">{text.routes[r.route].name}</span>
                      <Turned
                        counts={{
                          good: r.asExpected,
                          better: r.better,
                          worse: r.worse,
                          open: r.open + r.notCarriedOut,
                        }}
                      />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Panel>
          <Panel title={t.lessons}>
            {lessons.length === 0 ? (
              <p className="a-soft">{t.lessonsNone}</p>
            ) : (
              <ul className="a-lines">
                {lessons.map((l) => (
                  <li key={l.id} className="s-lesson">
                    <div>
                      <Link className="a-strong a-link" href={`/lessons/${l.id}`}>
                        {l.slip}
                      </Link>
                      <p className="a-note">{l.device?.name ?? l.person?.name}</p>
                    </div>
                    {l.answeredAt ? (
                      <div>
                        <p>“{l.change}”</p>
                        <p className="a-note">
                          {l.answeredBy?.name}, {longDay(l.answeredAt, now)}
                        </p>
                      </div>
                    ) : (
                      <p className="a-soft">{t.lessonOpen}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <aside>
          <Panel title={t.tests}>
            <p className="a-strong s-before-lines">
              {wrong ? t.testsWrong(wrong, tests.added) : t.testsNone(tests.added, year)}
            </p>
            {numbers.reasons.length > 0 && (
              <ul className="a-lines s-slips">
                {numbers.reasons.slice(0, 5).map((r) => (
                  <li key={r.reason}>
                    <strong className="a-number">{amount(r.tests)}</strong>
                    <span>{r.reason}</span>
                  </li>
                ))}
              </ul>
            )}
            {tests.files > 0 && <p className="a-note s-after-lines">{t.wrongFiles(tests.files)}</p>}
          </Panel>
          {may.includes("EXPORT") && (
            <Panel title={t.take}>
              <ul className="a-lines">
                {exports.map(([key, icon, href]) => (
                  <li className="a-line-icon" key={key} style={{ alignItems: "center" }}>
                    <Icon name={icon} size={22} />
                    <div>
                      <a className="a-strong" href={href}>
                        {t.exports[key][0]}
                      </a>
                      <p className="a-note">{t.exports[key][1]}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </aside>
      </Columns>
      {all > 0 && (
        <div className="s-after">
          <Panel title={t.newest}>
            <Table
              label={t.newest}
              columns={[
                { label: t.head.battery, width: "12%" },
                { label: t.head.decided, width: "11%", extra: true },
                { label: t.head.by, width: "15%", extra: true },
                { label: t.head.what },
                { label: t.head.left, width: "17%", extra: true },
                { label: t.head.went, width: "17%" },
                { label: t.head.money, width: "13%", extra: true, end: true },
              ]}
            >
              {decisions.map((d) => {
                const result = how(d.outcomes);
                const last = d.outcomes[d.outcomes.length - 1];
                return (
                  <tr key={d.id}>
                    <th scope="row">
                      <Code href={`/parts/${d.part.id}`}>{d.part.code}</Code>
                    </th>
                    <td className="a-extra a-number">{shortDay(d.decidedAt, now)}</td>
                    <td className="a-extra">{d.person?.name}</td>
                    <td>
                      <Link className="a-link" href={`/decisions/${d.id}`}>
                        {text.routes[d.route].name}
                      </Link>
                    </td>
                    <td className="a-extra">
                      <HealthBar health={d.health} width={74} />
                    </td>
                    <td>
                      {last ? (
                        <span
                          className={
                            result === "open"
                              ? "a-note"
                              : `${result === "worse" ? "a-weak" : "a-good"} a-tone`
                          }
                        >
                          {text.outcomes[last.outcome]}
                        </span>
                      ) : daysBetween(d.decidedAt, now) >= 90 && may.includes("DECIDE") ? (
                        <Link className="a-strong a-link" href={`/decisions/${d.id}/outcome`}>
                          {t.tell}
                        </Link>
                      ) : (
                        <span className="a-note">{t.open}</span>
                      )}
                    </td>
                    <td className="a-extra a-end a-number">
                      {last?.moneySaved && moneyInTable(last.moneySaved)}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <p className="a-note s-under-table">{t.money}</p>
          </Panel>
        </div>
      )}
    </Frame>
  );
}

/** One box for each decision. When there are too many to count, the number says it. */
function Turned({ counts }: { counts: Record<How, number> }) {
  const kinds = (["good", "better", "worse", "open"] as const).filter((k) => counts[k] > 0);
  const all = kinds.reduce((sum, k) => sum + counts[k], 0);
  if (all > countable)
    return (
      <span className="s-boxes s-counts">
        {kinds.map((k) => (
          <span key={k}>
            <Box how={k} small />
            {t.many(counts[k], t.key[k])}
          </span>
        ))}
      </span>
    );
  return (
    <span
      className="s-boxes"
      role="img"
      aria-label={kinds.map((k) => t.many(counts[k], t.key[k])).join(", ")}
    >
      {kinds.flatMap((k) => Array.from({ length: counts[k] }, (_, i) => <Box key={k + i} how={k} />))}
    </span>
  );
}
