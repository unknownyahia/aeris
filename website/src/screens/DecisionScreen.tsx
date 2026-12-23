import type { Decision, NewOpinion, Opinion } from "@/api/types";
import { text } from "@/text";
import {
  ButtonLink,
  Caliper,
  Columns,
  Frame,
  Head,
  HealthChip,
  Message,
  Panel,
  TopBar,
  type Save,
  type Who,
} from "@/ui";
import { Link } from "@/ui/link";
import { longDay } from "@/ui/format";
import { askedOn, how, money } from "./decision-facts";
import { Findings } from "./HowSure";
import { OpinionForm } from "./OpinionForm";
import { Box } from "./OutcomeBox";

export type DecisionData = {
  who: Who;
  now: string;
  decision: Decision;
  mayDecide: boolean;
  /** May write a different view. */
  maySpeak: boolean;
  /** POST /decisions/{id}/opinions */
  write: Save<[NewOpinion], Opinion>;
};
const t = text.decision;

/** One decision with everything around it: why, why not something else, what was known, how it went, who sees it differently. */
export function DecisionScreen({ who, now, decision, mayDecide, maySpeak, write }: DecisionData) {
  const { part, organisation, person, outcomes, opinions } = decision;
  const ours = organisation.id === who.organisationId;
  const asked = askedOn(decision.decidedAt);
  return (
    <Frame active="reports" who={who}>
      <TopBar
        path={[
          { label: text.places.reports, href: "/reports" },
          { label: part.code, href: `/parts/${part.id}` },
          { label: t.crumb },
        ]}
      />
      <Head
        title={t.title[decision.route](part.code)}
        lead={t.by(person?.name ?? organisation.name, longDay(decision.decidedAt, now))}
      />
      <Columns main={1.35}>
        <div>
          {decision.replacedBy && (
            <Message
              tone="worn"
              title={t.newer}
              action={
                <p>
                  <Link href={`/decisions/${decision.replacedBy}`}>{t.toNewer}</Link>
                </p>
              }
            >
              {t.newerWhat}
            </Message>
          )}
          <Panel title={t.why}>
            <p className="s-why">“{decision.reason}”</p>
            {ours && (
              <div className="s-why-not">
                <h3 className="a-label">{t.whyNot}</h3>
                {!decision.others ? (
                  <p className="a-soft">{t.nobodyAsked}</p>
                ) : decision.others.length === 0 ? (
                  <p className="a-soft">{t.nothingElse}</p>
                ) : (
                  <dl className="a-lines">
                    {decision.others.map((o) => (
                      <div className="a-line" key={o.route}>
                        <dt className="a-strong s-route">{text.routes[o.route].name}</dt>
                        <dd>{o.whyNot}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </div>
            )}
            {decision.replaces && (
              <p className="a-note s-under-table">
                {t.before} <Link href={`/decisions/${decision.replaces}`}>{t.toBefore}</Link>
              </p>
            )}
          </Panel>
          <Panel title={t.known} right={decision.health && <HealthChip health={decision.health} />}>
            {decision.health ? (
              <>
                <Caliper health={decision.health} small />
                {decision.findings.length > 0 && (
                  <Findings
                    findings={decision.findings}
                    part={{ id: part.id, health: decision.health }}
                    tests={[]}
                    organisationId={who.organisationId}
                    now={now}
                  />
                )}
              </>
            ) : (
              <p className="a-soft">{t.noResult}</p>
            )}
          </Panel>
        </div>
        <aside>
          {ours ? (
            <>
              <Panel title={t.went}>
                {outcomes.length === 0 ? (
                  <p className="a-soft">{asked > now ? t.wentOpen(longDay(asked, now)) : t.wentLate}</p>
                ) : (
                  <ul className="a-lines">
                    {[...outcomes].reverse().map((o) => (
                      <li className="s-went" key={o.id}>
                        <Box how={how([o])} />
                        <div>
                          <p className="a-strong">{text.outcomes[o.outcome]}</p>
                          {o.note && <p>{o.note}</p>}
                          {o.moneySaved && (
                            <p>
                              {o.moneySaved.amount < 0
                                ? t.cost(money(o.moneySaved))
                                : t.saved(money(o.moneySaved))}
                            </p>
                          )}
                          <p className="a-note">
                            {o.person.name}, {longDay(o.recordedAt, now)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {mayDecide && !decision.replacedBy && (
                  <p style={{ marginTop: "var(--space-4)" }}>
                    <ButtonLink icon="edit" href={`/decisions/${decision.id}/outcome`}>
                      {outcomes.length ? t.tellMore : t.tell}
                    </ButtonLink>
                  </p>
                )}
              </Panel>
              <Panel title={t.views}>
                {opinions.length > 0 && (
                  <ul className="a-lines">
                    {opinions.map((o) => (
                      <li key={o.id} className="s-view">
                        <p>“{o.opinion}”</p>
                        {o.route && <p className="a-strong">{t.would(text.routes[o.route].name)}</p>}
                        <p className="a-note">
                          {o.person.name}, {longDay(o.writtenAt, now)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="a-note">{t.viewsWhat}</p>
                {maySpeak && <OpinionForm route={decision.route} write={write} />}
              </Panel>
            </>
          ) : (
            <Panel title={t.went}>
              <p className="a-soft">{t.ours(organisation.name)}</p>
            </Panel>
          )}
        </aside>
      </Columns>
    </Frame>
  );
}
