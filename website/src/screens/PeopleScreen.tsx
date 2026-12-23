import { Link } from "@/ui/link";
import type { Fleet, Invitation, Member, Permission, Role } from "@/api/types";
import { text } from "@/text";
import { Columns, Frame, Icon, initials, Panel, Table, Tabs, type Save, type Who } from "@/ui";
import { longDay, shortDay } from "@/ui/format";
import { InviteForm, Withdraw } from "./InviteForm";

export type PeopleData = {
  who: Who;
  now: string;
  /** The person who looks at the page. */
  personId: string;
  may: Permission[];
  members: Member[];
  invitations: Invitation[];
  fleets: Fleet[];
  invite: Save<[email: string, role: Role], Invitation>;
  withdraw: Save<[invitationId: string], undefined>;
};
const t = text.people;
const roles = Object.keys(text.roles) as Role[];

type Tab = keyof typeof t.tabs;
/** A tab appears as soon as its page exists: the package that connects the page adds it here. */
const ready: Tab[] = [
  "organisation",
  "people",
  "fleets",
  "shared",
  "devices",
  "protocols",
  "models",
  "account",
];
export const settingsTabs = (active: Tab, preview?: boolean) =>
  (Object.keys(t.tabs) as Tab[])
    .filter((id) => preview || ready.includes(id))
    .map((id) => ({ label: t.tabs[id], href: `/settings/${id}`, active: id === active }));

export function PeopleScreen({
  who,
  now,
  personId,
  may,
  members,
  invitations,
  fleets,
  invite,
  withdraw,
}: PeopleData) {
  const manage = may.includes("PEOPLE");
  return (
    <Frame active="settings" who={who}>
      <div className="a-head">
        <h1 className="a-title">{t.title}</h1>
      </div>
      <Tabs label={t.settings} tabs={settingsTabs("people", who.preview)} />
      <Columns>
        <Panel>
          <Table
            label={t.title}
            columns={[
              { label: t.head.name, width: "40%" },
              { label: t.head.role, width: "18%" },
              { label: t.head.fleets, width: "18%", extra: true },
              { label: t.head.since, width: "13%", extra: true },
              { label: text.actions.change, hidden: true, end: true },
            ]}
          >
            {members.map((m) => (
              <tr key={m.id}>
                <th scope="row">
                  <span className="s-person">
                    <span className="a-face" aria-hidden="true">
                      {initials(m.person.name)}
                    </span>
                    <span>
                      <span className="a-strong">
                        {m.person.name}
                        {m.person.id === personId && <span className="a-soft">, {t.you}</span>}
                      </span>
                      <span className="a-note">{m.email}</span>
                    </span>
                  </span>
                </th>
                <td style={{ fontWeight: 600 }}>{text.roles[m.role].name}</td>
                <td className="a-extra">
                  {m.fleets.length
                    ? m.fleets.map((id) => fleets.find((f) => f.id === id)?.name).join(", ")
                    : t.all}
                </td>
                <td className="a-extra a-number">{shortDay(m.since, now)}</td>
                <td className="a-end">
                  {manage && m.person.id !== personId && (
                    <Link
                      href={`/settings/people/${m.id}`}
                      aria-label={`${text.actions.change}: ${m.person.name}`}
                    >
                      {text.actions.change}
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          {invitations.map((i) => (
            <div className="s-invited" key={i.id}>
              <Icon name="clock" size={21} />
              <p>
                <strong>{i.email}</strong> {t.invited(text.roles[i.role].name, longDay(i.expiresAt, now))}
              </p>
              {manage && <Withdraw withdraw={withdraw} invitation={i} />}
            </div>
          ))}
        </Panel>
        <aside>
          {manage && (
            <Panel title={t.invite}>
              <InviteForm invite={invite} />
            </Panel>
          )}
          <Panel title={t.who}>
            <dl className="a-lines">
              {roles.map((r) => (
                <div key={r}>
                  <dt className="a-strong">{text.roles[r].name}</dt>
                  <dd className="a-note">{text.roles[r].may}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        </aside>
      </Columns>
    </Frame>
  );
}
