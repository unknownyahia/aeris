import type { AccessGrant, Partners, Permission } from "@/api/types";
import { text } from "@/text";
import { Code, Columns, CopyButton, Frame, Head, Panel, Table, Tabs, type Save, type Who } from "@/ui";
import { longDay } from "@/ui/format";
import { NewPartnerCode } from "./NewPartnerCode";
import { settingsTabs } from "./PeopleScreen";
import { EndGrant } from "./ShareForm";
import { isOpen, mayDo, untilWhen } from "./share-facts";

export type SharedData = {
  who: Who;
  now: string;
  may: Permission[];
  partners: Partners;
  /** GET /access-grants?direction=GIVEN, and RECEIVED: the open ones first */
  given: AccessGrant[];
  received: AccessGrant[];
  end: Save<[grantId: string], undefined>;
  renew: Save<[], Partners>;
};
const t = text.shared;

/** Everything that is open between this organisation and others, in both directions. */
export function SharedScreen({ who, now, may, partners, given, received, end, renew }: SharedData) {
  return (
    <Frame active="settings" who={who}>
      <Head title={t.title} lead={t.lead} />
      <Tabs label={text.people.settings} tabs={settingsTabs("shared", who.preview)} />
      <Columns>
        <div>
          <Panel title={t.given}>
            <Grants
              grants={given}
              now={now}
              none={t.givenNone}
              end={may.includes("SHARE") ? end : undefined}
            />
          </Panel>
          <Panel title={t.received}>
            <Grants grants={received} now={now} none={t.receivedNone} from />
          </Panel>
        </div>
        <aside>
          <Panel title={t.code}>
            <p className="s-partner-code">{partners.yourCode}</p>
            <p className="a-note">{t.codeWhat}</p>
            <div className="a-actions s-after-text">
              <CopyButton value={partners.yourCode}>{t.copy}</CopyButton>
              {may.includes("PEOPLE") && <NewPartnerCode renew={renew} />}
            </div>
          </Panel>
        </aside>
      </Columns>
    </Frame>
  );
}

function Grants({
  grants,
  now,
  none,
  from,
  end,
}: {
  grants: AccessGrant[];
  now: string;
  none: string;
  from?: boolean;
  end?: SharedData["end"];
}) {
  const open = grants.filter((g) => isOpen(g, now));
  const over = grants.filter((g) => !isOpen(g, now));
  return (
    <>
      {open.length === 0 ? (
        <p className="a-lead">{none}</p>
      ) : (
        <Table
          label={from ? t.received : t.given}
          columns={[
            { label: t.head.what, width: "20%" },
            { label: from ? t.head.from : t.head.who },
            { label: t.head.may, extra: true },
            { label: t.head.until, width: "17%", extra: true },
            ...(end ? [{ label: t.head.end, hidden: true, end: true, width: "13%" }] : []),
          ]}
        >
          {open.map((g) => (
            <tr key={g.id}>
              <th scope="row">
                <Thing grant={g} />
              </th>
              <td>
                {g.partner.name}
                <span className="a-note s-block">{g.purpose}</span>
                <span className="a-note s-only-narrow">{untilWhen(g, now)}</span>
              </td>
              <td className="a-extra">{mayDo(g)}</td>
              <td className="a-extra">{longDay(g.until, now)}</td>
              {end && (
                <td className="a-end">
                  <EndGrant grant={g} end={end} />
                </td>
              )}
            </tr>
          ))}
        </Table>
      )}
      {over.length > 0 && (
        <details className="s-details">
          <summary>{t.earlier}</summary>
          <ul>
            {over.map((g) => (
              <li key={g.id}>
                <Thing grant={g} /> {g.partner.name}
                <span className="a-note s-block">{t.ended(longDay(g.withdrawnAt ?? g.until, now))}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
function Thing({ grant: { part, drone } }: { grant: AccessGrant }) {
  const thing = part ?? drone;
  if (!thing?.code) return <span className="a-soft">{t.hidden}</span>;
  // The page of a drone comes later, so its code is no link yet.
  return part ? <Code href={`/parts/${part.id}`}>{part.code}</Code> : <Code>{thing.code}</Code>;
}
