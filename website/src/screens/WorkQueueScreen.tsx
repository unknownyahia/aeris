import { Link } from "@/ui/link";
import type { WorkItem, WorkQueue } from "@/api/types";
import { text } from "@/text";
import {
  ButtonLink,
  Caliper,
  Code,
  Columns,
  Done,
  Frame,
  HealthBar,
  HealthChip,
  Icon,
  type IconName,
  Panel,
  percentOf,
  Sentence,
  type Who,
} from "@/ui";
import { daysBetween, longDay, percent, shortDay } from "@/ui/format";
import { FirstSteps, stepsLeft, type FirstStepsDone } from "./FirstSteps";

export type WorkQueueData = {
  who: Who;
  now: string;
  work: WorkQueue;
  /** What a new customer has not done yet. Only as long as there is no first result. */
  first?: FirstStepsDone;
  /** Somebody who may invite others. */
  invites?: boolean;
  /** This is not the first page. */
  later?: boolean;
};
const t = text.queue;
/** How long a result counts (docs/how-it-works.md). */
const validDays = 180;

/** Where the thing is solved. */
export function solveAt(item: WorkItem) {
  const part = item.part && `/parts/${item.part.id}`;
  switch (item.kind) {
    case "TEST_DUE":
      return `${part}/test`;
    case "DECISION_NEEDED":
      return `${part}/decide`;
    case "TAKE_OUT":
      return `/drones/${item.where?.drone?.id}/swap?slot=${item.where?.drone?.slot}`;
    case "IDENTITY_DISPUTED":
      return `${part}/number`;
    case "OUTCOME_MISSING":
      return `/decisions/${item.decision?.id}/outcome`;
    case "FILE_BLOCKED":
      return `${part}#tests`;
    case "SAME_SLIP":
      return `/lessons/${item.lesson?.id}`;
  }
}
/** One to-do in two plain sentences: what is the matter, and why. */
export function sentence(item: WorkItem, now: string): { title: string; why: string } {
  const drone = item.where?.state === "INSTALLED" ? item.where.drone?.code : undefined;
  const since = item.where?.since;
  const left = percentOf(item.health);
  const place = drone ? t.flies(drone) : since ? t.shelfSince(longDay(since, now)) : "";
  const { decision, lesson } = item;
  const measured = item.health?.measuredAt;
  const tested = measured ? t.testedOn(longDay(measured, now), item.health!.cycles) : "";
  switch (item.kind) {
    case "DECISION_NEEDED":
      if (decision) {
        const day = longDay(decision.decidedAt, now);
        const why = left == null ? t.noTestLeft(day) : t.nowLeft(day, percent(left));
        return { title: t.stillRight(text.routes[decision.route].ask), why: `${why} ${place}`.trim() };
      }
      return drone
        ? { title: t.leftFlies(percent(left ?? 0), drone), why: tested }
        : { title: t.leftUndecided(percent(left ?? 0)), why: place || tested };
    case "TAKE_OUT":
      return {
        title: t.comesOut(drone ?? ""),
        why: t.comesOutWhy(text.routes[decision!.route].name, longDay(decision!.decidedAt, now)),
      };
    case "TEST_DUE":
      if (item.health?.measuredAt)
        return {
          title: t.tooOld(daysBetween(item.health.measuredAt, now)),
          why: `${place} ${t.counts(validDays)}`,
        };
      return drone && since
        ? { title: t.neverTested(daysBetween(since, now)), why: t.cameWithout(drone, longDay(since, now)) }
        : { title: t.noTest, why: place };
    case "IDENTITY_DISPUTED":
      return { title: t.twice, why: t.twiceWhere(item.number ?? "", item.otherPart?.code ?? "") };
    case "OUTCOME_MISSING":
      return {
        title: t.outcome(decision!.route),
        why: t.decidedAgo(text.routes[decision!.route].name, daysBetween(decision!.decidedAt, now)),
      };
    case "FILE_BLOCKED":
      return { title: t.blocked, why: t.blockedWhat };
    case "SAME_SLIP":
      return {
        title: lesson!.again ? t.slipBack(lesson!.slip) : t.slip(lesson!.slip),
        why: t.slipWhere(lesson!.device, lesson!.person),
      };
  }
}
const icons: Record<WorkItem["kind"], IconName> = {
  TEST_DUE: "bench",
  DECISION_NEEDED: "check",
  TAKE_OUT: "swap",
  IDENTITY_DISPUTED: "search",
  OUTCOME_MISSING: "edit",
  FILE_BLOCKED: "file",
  SAME_SLIP: "search",
};

/** One line of the list. Without `mine` it only says who will do it. */
function ToDo({ item, now }: { item: WorkItem; now: string }) {
  const says = sentence(item, now);
  const about = item.part?.code ?? item.lesson?.slip ?? "";
  return (
    <li className="a-line s-todo">
      {item.part ? (
        <div>
          <Code href={`/parts/${item.part.id}`}>{item.part.code}</Code>
          <HealthBar health={item.health} />
        </div>
      ) : (
        <div>
          <span className="s-todo-sign">
            <Icon name="alert" size={26} weight={2} />
          </span>
        </div>
      )}
      <div>
        <h3>
          <Sentence>{says.title}</Sentence>
        </h3>
        <p className="a-soft">
          <Sentence>{says.why}</Sentence>
        </p>
        {!item.mine && (
          <p className="a-note s-todo-who">
            {item.assignedTo ? t.waitsFor(item.assignedTo.name) : t.solves[item.kind]}
          </p>
        )}
      </div>
      {item.mine && (
        <div className="s-todo-end">
          <ButtonLink
            icon={icons[item.kind]}
            href={solveAt(item)}
            aria-label={`${text.work[item.kind].action}: ${about}`}
          >
            {text.work[item.kind].action}
          </ButtonLink>
          <Link
            className="s-icon"
            href={`/work/${item.id}`}
            aria-label={t.options(about)}
            title={text.toDo.who}
          >
            <Icon name="more" size={22} weight={3} />
          </Link>
        </div>
      )}
    </li>
  );
}

/** The first page after signing in: what needs a person, the most urgent first. */
export function WorkQueueScreen({ who, now, work, first: steps, invites, later }: WorkQueueData) {
  const mine = work.items.filter((i) => i.mine);
  const others = work.items.filter((i) => !i.mine);
  const [first, ...rest] = mine;
  const lead = later ? undefined : first;
  const begins = steps && work.items.length === 0;
  const list = lead ? rest : mine;
  const next = work.later[0];
  const why = lead && sentence(lead, now);
  /** What is left says something about these. A number on two batteries has nothing to do with it. */
  const measured =
    lead?.health?.capacityAh != null &&
    ["DECISION_NEEDED", "TAKE_OUT", "TEST_DUE", "OUTCOME_MISSING"].includes(lead.kind);
  return (
    <Frame active="work" who={who}>
      <section className="a-field" aria-labelledby="queue">
        <h1 id="queue" className="a-title s-loud">
          {begins ? text.first.welcome(who.person.split(" ")[0]) : t.title(who.toDos)}
        </h1>
        {lead ? (
          <>
            <div className="s-lead">
              <div>
                {lead.part && (
                  <p className="a-actions">
                    <Code href={`/parts/${lead.part.id}`}>{lead.part.code}</Code>
                    {measured && <HealthChip health={lead.health} />}
                  </p>
                )}
                <h2 className="a-subtitle">
                  <Sentence>{why!.title}</Sentence>
                </h2>
                <p className="a-lead">
                  <Sentence>
                    {lead.kind === "DECISION_NEEDED" && !lead.decision && lead.health?.measuredAt
                      ? t.tested(longDay(lead.health.measuredAt, now), lead.health.cycles)
                      : why!.why}
                  </Sentence>
                </p>
              </div>
              <div className="a-actions">
                <ButtonLink kind="field" large href={solveAt(lead)}>
                  {lead.kind === "DECISION_NEEDED" ? t.decideNow : text.work[lead.kind].action}
                </ButtonLink>
                {measured && (
                  <ButtonLink kind="field-plain" large href={`/parts/${lead.part!.id}`}>
                    {t.seeTests}
                  </ButtonLink>
                )}
                <Link
                  className="s-icon s-icon-field"
                  href={`/work/${lead.id}`}
                  aria-label={t.options(lead.part?.code ?? lead.lesson?.slip ?? "")}
                  title={text.toDo.who}
                >
                  <Icon name="more" size={24} weight={3} />
                </Link>
              </div>
            </div>
            {measured && <Caliper health={lead.health} />}
          </>
        ) : (
          work.items.length === 0 && (
            <p className="a-lead" style={{ marginTop: "var(--space-4)" }}>
              <Sentence>
                {begins
                  ? text.first.lead(stepsLeft(steps))
                  : next
                    ? t.nothing(longDay(next.on, now), next.part.code)
                    : t.nothingAhead}
              </Sentence>
            </p>
          )
        )}
      </section>
      <Columns main={2.6}>
        <div className="a-stack">
          {steps && <FirstSteps done={steps} main={!lead} invites={!!invites} />}
          {list.length > 0 ? (
            <Panel title={later ? t.goesOn : lead ? t.then(who.toDos - 1) : undefined}>
              <ol className="a-lines">
                {list.map((item) => (
                  <ToDo key={item.id} {...{ item, now }} />
                ))}
              </ol>
            </Panel>
          ) : (
            !lead &&
            !steps &&
            others.length === 0 && (
              <Panel>
                <Done level={2} title={t.title(0)} />
              </Panel>
            )
          )}
          {others.length > 0 && (
            <Panel title={t.others}>
              <p className="a-note s-before-lines">{t.othersWhat}</p>
              <ol className="a-lines">
                {others.map((item) => (
                  <ToDo key={item.id} {...{ item, now }} />
                ))}
              </ol>
            </Panel>
          )}
          {(work.next || later) && (
            <div className="a-actions">
              {work.next && (
                <ButtonLink icon="down" href={`/?from=${encodeURIComponent(work.next)}`}>
                  {t.more}
                </ButtonLink>
              )}
              {later && (
                <ButtonLink kind="quiet" href="/">
                  {t.first}
                </ButtonLink>
              )}
            </div>
          )}
        </div>
        <aside>
          {work.later.length > 0 && (
            <Panel title={t.later}>
              <ul className="a-lines s-later">
                {work.later.map((l) => (
                  <li key={l.part.id + l.kind}>
                    <strong className="a-number">{shortDay(l.on, now)}</strong>
                    <span>{text.work[l.kind].short}</span>
                    <Code href={`/parts/${l.part.id}`}>{l.part.code}</Code>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title={t.done}>
            <p className="a-soft">
              {t.doneText(work.thisWeek.tests, work.thisWeek.swaps, work.thisWeek.decisions)}{" "}
              <Link href="/reports">{t.allDecisions}</Link>
            </p>
          </Panel>
        </aside>
      </Columns>
    </Frame>
  );
}
