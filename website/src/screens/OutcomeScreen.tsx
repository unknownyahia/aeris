import type { Decision, NewOutcome, Outcome } from "@/api/types";
import { text } from "@/text";
import { Columns, Frame, Head, HealthChip, Panel, TopBar, type Save, type Who } from "@/ui";
import { longDay } from "@/ui/format";
import { OutcomeForm } from "./OutcomeForm";

export type OutcomeData = {
  who: Who;
  now: string;
  decision: Decision;
  /** POST /decisions/{id}/outcomes */
  save: Save<[NewOutcome], Outcome>;
};
const t = text.outcome;

/** Weeks later: was the decision right? This is where AERIS and its people learn from it. */
export function OutcomeScreen({ who, now, decision, save }: OutcomeData) {
  const { part, person, organisation, route, reason, health, others } = decision;
  return (
    <Frame active="work" who={who}>
      <TopBar
        path={[
          { label: text.places.work, href: "/" },
          { label: text.decision.crumb, href: `/decisions/${decision.id}` },
          { label: part.code },
        ]}
      />
      <Head
        title={t.title(part.code)}
        lead={t.lead(
          person?.name ?? organisation.name,
          longDay(decision.decidedAt, now),
          text.routes[route].name,
        )}
      />
      <Columns main={1.35}>
        <Panel>
          <OutcomeForm save={save} back={`/decisions/${decision.id}`} />
        </Panel>
        <aside>
          <Panel title={text.decision.why} right={health && <HealthChip health={health} />}>
            <p className="s-why s-why-small">{text.quoted(reason)}</p>
            {others && others.length > 0 && (
              <div className="s-why-not">
                <h3 className="a-label">{text.decision.whyNot}</h3>
                <dl className="a-lines">
                  {others.map((o) => (
                    <div key={o.route}>
                      <dt className="a-strong">{text.routes[o.route].name}</dt>
                      <dd>{o.whyNot}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </Panel>
        </aside>
      </Columns>
    </Frame>
  );
}
