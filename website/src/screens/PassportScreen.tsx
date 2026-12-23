import type { CSSProperties } from "react";
import type { BatteryPassport, ModelDocument, PartType, Permission } from "@/api/types";
import { text } from "@/text";
import { Code, Columns, Frame, Line, Panel, QrCode, Source, Table, TopBar, type Who } from "@/ui";
import { shortDay } from "@/ui/format";
import { Link } from "@/ui/link";
import { count, groups, known, lineOfForm, stateOf, type Fact, type State } from "./passport-facts";
import { PrintButton } from "./PrintButton";

export type PassportData = {
  who: Who;
  now: string;
  may: Permission[];
  /** GET /parts/{partId}/passport */
  passport: BatteryPassport;
  /** GET /part-types/{typeId} */
  type: PartType;
  /** GET /part-types/{typeId}/documents */
  documents: ModelDocument[];
};
const t = text.passport;

/** What the EU asks about this battery, fact by fact, and what AERIS knows of it. */
export function PassportScreen({ who, now, may, passport, type, documents }: PassportData) {
  const base = `/parts/${passport.partId}`;
  const all = count(passport);
  const parts = groups(passport.facts);
  /** Only whoever entered the model may change it. */
  const enter = may.includes("SETUP") && type.whose === "YOURS" ? `/models/${type.id}/edit` : null;
  return (
    <Frame active="parts" who={who}>
      <TopBar
        path={[
          { label: text.places.parts, href: "/parts" },
          { label: passport.code, href: base },
          { label: t.link },
        ]}
      >
        <PrintButton>{t.print}</PrintButton>
      </TopBar>
      <section className="a-field" aria-labelledby="passport">
        <div className="s-eu">
          <div>
            <h1 id="passport" className="a-subtitle">
              {t.title(passport.code)}
            </h1>
            <p className="a-lead">{passport.needed ? t.lead : t.notNeeded}</p>
            <p className="s-eu-count">
              <strong className="s-loud">{all.known}</strong>
              <span>{t.of(all.known, all.of)}</span>
            </p>
          </div>
          <div className="s-eu-code">
            <QrCode value={passport.address} size={116} label={passport.address} />
          </div>
        </div>
        <div className="s-eu-boxes">
          {parts.map(([key, facts]) => (
            <div key={key}>
              <h2 className="a-strong">{t.groups[key][0]}</h2>
              <ul>
                {facts.map((fact) => (
                  <li key={fact.number}>
                    <Box fact={fact} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <ul className="s-eu-key">
            {(["known", "missing"] as State[]).map((state) => (
              <li key={state}>
                <i data-state={state} aria-hidden="true" />
                {t.key[state]}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <Columns main={2.1}>
        <div>
          {parts.map(([key, facts]) => (
            <Panel key={key} title={t.groups[key][0]}>
              <p className="a-note s-under-title">{t.groups[key][1]}</p>
              <Table
                label={t.groups[key][0]}
                columns={[
                  { label: t.head.number, width: "44px", hidden: true },
                  { label: t.head.fact, width: "34%" },
                  { label: t.head.value },
                ]}
              >
                {facts.map((fact) => (
                  <Row
                    key={fact.number}
                    {...{ fact, type, documents, now }}
                    enter={fact.about === "MODEL" ? enter : `${base}/number`}
                  />
                ))}
              </Table>
            </Panel>
          ))}
        </div>
        <aside>
          <Panel title={t.take}>
            <ul className="a-lines">
              {may.includes("EXPORT") &&
                (["AAS", "JSON_LD"] as const).map((form) => (
                  <Line
                    key={form}
                    icon="file"
                    title={<a href={`${base}/passport/file?form=${form}`}>{t.files[form][0]}</a>}
                  >
                    {t.files[form][1]}
                  </Line>
                ))}
              <Line
                icon="scan"
                title={
                  <a href={passport.address} target="_blank" rel="noreferrer">
                    {t.stranger}
                  </a>
                }
              >
                {t.strangerWhat}
              </Line>
            </ul>
          </Panel>
          <Panel title={t.forms}>
            <p className="a-note s-under-title">{t.formsWhat}</p>
            <ul className="a-lines">
              {passport.forms.map((form) => (
                <li key={form.part}>
                  <p className="a-line a-strong s-ends">
                    <span>{t.form[form.name]}</span>
                    <span className="a-number">{t.formOf(form.known, form.needed)}</span>
                  </p>
                  <p
                    className="s-eu-bar"
                    aria-hidden="true"
                    style={{ "--part": form.known / form.needed } as CSSProperties}
                  />
                  {form.missing.length > 0 && (
                    <details className="a-note">
                      <summary>{t.formMissing}</summary>
                      <ul>
                        {form.missing.map((line) => (
                          <li key={line} lang="en">
                            {lineOfForm(line)}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </Panel>
          <p className="a-note s-honest">{t.honest}</p>
        </aside>
      </Columns>
    </Frame>
  );
}

/** One fact at a glance. It leads to its line below. */
function Box({ fact }: { fact: Fact }) {
  const state = stateOf(fact);
  const says = t.box(fact.number, t.facts[fact.key], t.key[state]);
  return (
    <a href={`#fact-${fact.number}`} data-state={state} title={says} aria-label={says}>
      {fact.number}
    </a>
  );
}

function Row({
  fact,
  type,
  documents,
  now,
  enter,
}: {
  fact: Fact;
  type: PartType;
  documents: ModelDocument[];
  now: string;
  enter: string | null;
}) {
  const lines = known(fact, type, documents);
  return (
    <tr id={`fact-${fact.number}`} className="s-eu-row">
      <td className="a-number a-soft">{fact.number}</td>
      <th scope="row">{t.facts[fact.key]}</th>
      <td>
        {lines.map(({ words, href, basis, at, source }) => (
          <span key={words} className="s-eu-line">
            {href ? (
              <a href={href}>{words}</a>
            ) : fact.key === "identifier" ? (
              <Code plain>{words}</Code>
            ) : (
              <strong className="a-strong">{words}</strong>
            )}
            <span className="a-note">
              {basis && <Source basis={basis} />}
              {at && ` ${shortDay(at, now)}`}
              {source?.url ? (
                <a href={source.url} target="_blank" rel="noreferrer">
                  {source.name}
                </a>
              ) : (
                source?.name
              )}
            </span>
          </span>
        ))}
        {!fact.known && (
          <span className="s-eu-line">
            <span className="a-soft">{lines.length ? t.partly : t.key.missing}</span>
            {enter && fact.needed && canEnter(fact) && (
              <Link className="a-link a-note" href={enter}>
                {t.enter}
              </Link>
            )}
          </span>
        )}
      </td>
    </tr>
  );
}
/** Facts of the model, and those that stand on the plate. Everything else comes from tests or from the EU. */
const canEnter = (fact: Fact) =>
  fact.about === "MODEL" ||
  ["serialNumber", "placeOfManufacture", "monthOfManufacture", "firstUse", "status"].includes(fact.key);
