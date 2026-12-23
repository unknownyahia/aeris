import { notFound } from "next/navigation";
import { PersonScreen } from "@/screens/PersonScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { changeMember, endMembership } from "../../actions";

export const generateMetadata = titled(() => text.people.title);

export default async function Page({ params }: { params: Promise<{ member: string }> }) {
  const { member: id } = await params;
  const { api, me, who, may, now } = await here();
  const [members, fleets] = await Promise.all([
    need(api.GET("/members", { params: { query: { limit: 200 } } })),
    need(api.GET("/fleets")),
  ]);
  const member = members.items.find((m) => m.id === id);
  if (!member) notFound();
  return (
    <PersonScreen
      key={member.id}
      {...{ who, now, may, member }}
      personId={me.id}
      fleets={fleets.items}
      save={changeMember.bind(null, who.organisationId, member.id)}
      end={endMembership.bind(null, who.organisationId, member.id)}
    />
  );
}
