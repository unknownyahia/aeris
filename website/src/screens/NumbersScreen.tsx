import type {
  ElectronicsChange,
  Identifier,
  NewElectronics,
  NewNumber,
  NumberChange,
  Part,
  PartChange,
  Permission,
} from "@/api/types";
import { text } from "@/text";
import { Chip, Code, Columns, Facts, Frame, Head, Panel, Steps, TopBar, type Save, type Who } from "@/ui";
import { calendarDay, longDay, monthYear } from "@/ui/format";
import { Link } from "@/ui/link";
import { AddNumber, ChangeFacts, ChangeNumber, ReplaceElectronics } from "./NumberForms";
import { counts, ended, knownCycles, mayChange, typedFacts } from "./number-facts";

export type NumbersData = {
  who: Who;
  now: string;
  may: Permission[];
  part: Part;
  /** POST /parts/{partId}/identifiers */
  add: Save<[number: NewNumber], Identifier>;
  /** PATCH /parts/{partId}/identifiers/{identifierId} */
  change: Save<[numberId: string, change: NumberChange], Identifier>;
  /** POST /parts/{partId}/electronics-changes */
  replace: Save<[change: NewElectronics], ElectronicsChange>;
  /** PATCH /parts/{partId}, with the version that this page shows */
  save: Save<[change: PartChange], Part>;
};
const t = text.numbers;

/** Which battery is this: its numbers, its electronics, and what is known about it. */
export function NumbersScreen({ who, now, may, part, add, change, replace, save }: NumbersData) {
  const allowed = mayChange(part, who.organisationId, may);
  const now_ = part.identifiers.filter(counts);
  const old = part.identifiers.filter((n) => !counts(n));
  const battery = part.type.category === "BATTERY";
  const today = calendarDay(now);
  return (
    <Frame active="parts" who={who}>
      <TopBar
        path={[
          { label: text.places.parts, href: "/parts" },
          { label: part.code, href: `/parts/${part.id}` },
          { label: text.battery.numbers },
        ]}
      />
      <Head title={t.title(part.code)} lead={allowed ? t.lead : t.readOnly} />
      <Columns main={1.45}>
        <div>
          <Panel title={t.list}>
            {now_.length === 0 && (
              <p className="a-strong">
                {t.none}
                {part.noNumberReason && <span className="a-soft">: {part.noNumberReason}</span>}
              </p>
            )}
            <ul className="s-numbers">
              {now_.map((n) => (
                <li key={n.id}>
                  <p className="s-number-line">
                    <span className="a-note">{t.kinds[n.scheme]}</span>
                    {n.status === "DISPUTED" && <Chip tone="weak">{t.states.DISPUTED}</Chip>}
                  </p>
                  <p className="s-number-value">
                    <Code>{n.value}</Code>{" "}
                    <span className="a-note">{t.since(longDay(n.recordedAt, now))}</span>
                  </p>
                  {(n.alsoOn?.length || n.alsoElsewhere) && (
                    <p>
                      {n.alsoOn?.map((o) => (
                        <Link key={o.id} href={`/parts/${o.id}/number`}>
                          {t.twice(o.code)}
                        </Link>
                      ))}{" "}
                      {n.alsoElsewhere && t.twiceElsewhere} <span className="a-soft">{t.twiceAsk}</span>
                    </p>
                  )}
                  {n.status === "DISPUTED" && n.note && <p className="a-note">{n.note}</p>}
                  {allowed && <ChangeNumber {...{ add, change }} number={n} />}
                </li>
              ))}
            </ul>
            {allowed && <AddNumber add={add} open={now_.length === 0} />}
            {old.length > 0 && (
              <details className="s-details">
                <summary>{t.earlier(old.length)}</summary>
                <ul>
                  {old.map((n) => (
                    <li key={n.id}>
                      <Code plain>{n.value}</Code> <span className="a-note">{t.kinds[n.scheme]}</span>
                      <span className="a-note s-block">{ended(n, now)}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Panel>
          {battery && (
            <Panel title={t.electronics}>
              <span id="electronics" className="s-anchor" />
              <p className="a-note s-under-title">{t.electronicsWhat}</p>
              {part.electronicsChanges.length > 0 && (
                <Steps
                  steps={part.electronicsChanges.map((c) => ({
                    title: t.changed(longDay(c.changedAt, now)),
                    note: [t.before(c.cyclesBefore, c.exact), c.note].filter(Boolean).join(". "),
                  }))}
                />
              )}
              {allowed && (
                <ReplaceElectronics
                  now={now}
                  old={now_.find((n) => n.scheme === "ELECTRONICS_ID") ?? null}
                  known={knownCycles(part)}
                  replace={replace}
                />
              )}
            </Panel>
          )}
        </div>
        <aside>
          <Panel title={t.facts}>
            {allowed ? (
              <ChangeFacts
                start={typedFacts(part.code, part.battery)}
                today={today}
                battery={battery}
                save={save}
              />
            ) : (
              <Facts
                facts={[
                  { label: t.fact.code, value: part.code },
                  {
                    label: t.fact.manufacturedMonth,
                    value: part.battery?.manufacturedMonth
                      ? monthYear(`${part.battery.manufacturedMonth}-15T00:00:00Z`)
                      : t.unknown,
                  },
                  {
                    label: t.fact.firstUsedOn,
                    value: part.battery?.firstUsedOn ? longDay(part.battery.firstUsedOn) : t.unknown,
                  },
                  { label: t.fact.manufacturedPlace, value: part.battery?.manufacturedPlace ?? t.unknown },
                  { label: t.fact.batchCode, value: part.battery?.batchCode ?? t.unknown },
                  { label: t.fact.euStatus, value: t.eu[part.battery?.euStatus ?? "ORIGINAL"] },
                ]}
              />
            )}
          </Panel>
        </aside>
      </Columns>
    </Frame>
  );
}
