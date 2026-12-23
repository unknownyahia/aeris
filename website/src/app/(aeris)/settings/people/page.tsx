import { PeopleScreen } from "@/screens/PeopleScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { invite, withdraw } from "../actions";

export const generateMetadata = titled(() => text.people.title);

export default async function Page() {
  const { api, me, who, may, now } = await here();
  const [members, invitations, fleets] = await Promise.all([
    need(api.GET("/members", { params: { query: { limit: 200 } } })),
    may.includes("PEOPLE") ? need(api.GET("/invitations")) : { items: [] },
    need(api.GET("/fleets")),
  ]);
  return (
    <PeopleScreen
      {...{ who, now, may }}
      personId={me.id}
      members={members.items}
      invitations={invitations.items}
      fleets={fleets.items}
      invite={invite.bind(null, who.organisationId)}
      withdraw={withdraw.bind(null, who.organisationId)}
    />
  );
}
