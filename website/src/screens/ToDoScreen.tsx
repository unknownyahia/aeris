import type { Solver, WorkChange, WorkItem } from "@/api/types";
import { text } from "@/text";
import {
  ButtonLink,
  Code,
  Columns,
  Frame,
  Head,
  HealthChip,
  Line,
  Message,
  Panel,
  Sentence,
  TopBar,
  type Save,
  type Who,
} from "@/ui";
import { longDay } from "@/ui/format";
import { GiveForm, PutAsideForm } from "./ToDoForms";
import { sentence, solveAt } from "./WorkQueueScreen";

export type ToDoData = {
  who: Who;
  now: string;
  item: WorkItem;
  /** GET /work-items/{id}/people */
  solvers: Solver[];
  /** This person may solve it, whoever it belongs to. */
  mayChange: boolean;
  /** PATCH /work-items/{id} */
  change: Save<[WorkChange], WorkItem>;
};
const t = text.toDo;

/** One to-do: who does it, or why nobody has to. */
export function ToDoScreen({ who, now, item, solvers, mayChange, change }: ToDoData) {
  const says = sentence(item, now);
  const open = item.status === "OPEN";
  const from = item.assignedTo && item.given && (
    <p className="a-note" style={{ marginTop: "var(--space-4)" }}>
      {t.from(item.given.by?.name ?? text.product, item.assignedTo.name, longDay(item.given.at, now))}
    </p>
  );
  return (
    <Frame active="work" who={who}>
      <TopBar path={[{ label: text.places.work, href: "/" }, { label: item.part?.code ?? t.crumb }]}>
        {open && mayChange && <ButtonLink href={solveAt(item)}>{text.work[item.kind].action}</ButtonLink>}
      </TopBar>
      <Head title={says.title} lead={<Sentence>{says.why}</Sentence>}>
        {item.part && (
          <>
            <Code href={`/parts/${item.part.id}`}>{item.part.code}</Code>
            <HealthChip health={item.health} />
          </>
        )}
      </Head>
      {!open ? (
        <Columns main={0}>
          <Panel>
            <Message
              tone="good"
              title={item.status === "DONE" ? t.isDone : t.wasPutAside}
              action={
                <p style={{ marginTop: "var(--space-3)" }}>
                  <ButtonLink href="/">{t.toQueue}</ButtonLink>
                </p>
              }
            >
              {item.dismissReason ? t.wasPutAsideWhy(item.dismissReason) : t.isDoneWhat}
            </Message>
          </Panel>
        </Columns>
      ) : !mayChange ? (
        <Columns main={0}>
          <Panel title={t.who}>
            <ul className="a-lines">
              <Line
                icon="person"
                title={
                  item.assignedTo ? text.queue.waitsFor(item.assignedTo.name) : text.queue.solves[item.kind]
                }
              >
                {!item.assignedTo && text.listed(...solvers.map((s) => s.person.name))}
              </Line>
            </ul>
            {from}
          </Panel>
        </Columns>
      ) : (
        <Columns main={1}>
          <Panel title={t.who}>
            <GiveForm {...{ item, solvers, change }} />
            {from}
          </Panel>
          <Panel title={t.aside}>
            {item.kind === "SAME_SLIP" ? (
              <p className="a-soft">{t.question}</p>
            ) : (
              <PutAsideForm change={change} />
            )}
          </Panel>
        </Columns>
      )}
    </Frame>
  );
}
