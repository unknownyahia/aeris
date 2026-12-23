import { notFound } from "next/navigation";
import { ShareScreen } from "@/screens/ShareScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { endGrant, findPartner } from "../../../settings/shared/actions";
import { givePart, movePart } from "../actions";

export const generateMetadata = titled(() => text.actions.share);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  if (!may.includes("SHARE")) notFound();
  const part = await need(api.GET("/parts/{partId}", { params: { path: { partId: id } } }));
  const [partners, grants] = await Promise.all([
    need(api.GET("/partners")),
    need(api.GET("/access-grants", { params: { query: { direction: "GIVEN", partId: id } } })),
  ]);
  const organisation = who.organisationId;
  return (
    <ShareScreen
      {...{ who, now, part, partners }}
      grants={grants.items}
      find={findPartner.bind(null, organisation)}
      give={givePart.bind(null, organisation)}
      move={movePart.bind(null, organisation, part.id, part.version)}
      end={endGrant.bind(null, organisation)}
    />
  );
}
