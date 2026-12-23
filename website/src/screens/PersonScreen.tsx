import type { Fleet, Member, Permission, Role } from "@/api/types";
import { text } from "@/text";
import { Columns, Frame, Head, Panel, TopBar, type Save, type Who } from "@/ui";
import { longDay } from "@/ui/format";
import { EndAccess, RoleForm } from "./RoleForm";

export type PersonData = {
  who: Who;
  now: string;
  /** The person who looks at the page. */
  personId: string;
  may: Permission[];
  member: Member;
  fleets: Fleet[];
  save: Save<[role: Role, fleets: string[]], Member>;
  end: Save<[], undefined>;
};
const t = text.person;

/** One person in the organisation: the role, the fleets, and the end of the access. */
export function PersonScreen({ who, now, personId, may, member, fleets, save, end }: PersonData) {
  const { name } = member.person;
  const manage = may.includes("PEOPLE") && member.person.id !== personId;
  const since = longDay(member.since, now);
  return (
    <Frame active="settings" who={who}>
      <TopBar path={[{ label: text.people.title, href: "/settings/people" }, { label: name }]} />
      <Head
        title={name}
        lead={
          member.email ? t.lead(member.email, who.organisation, since) : t.leadShort(who.organisation, since)
        }
      />
      <Columns main={manage ? 1.9 : 0}>
        {manage ? (
          <Panel>
            <RoleForm member={member} fleets={fleets} save={save} />
          </Panel>
        ) : (
          <Panel title={text.roles[member.role].name}>
            <p className="a-lead">{text.roles[member.role].may}.</p>
            {member.person.id === personId && may.includes("PEOPLE") && <p className="a-note">{t.you}</p>}
          </Panel>
        )}
        {manage && (
          <aside>
            <Panel title={t.end}>
              <EndAccess name={name} end={end} />
            </Panel>
          </aside>
        )}
      </Columns>
    </Frame>
  );
}
