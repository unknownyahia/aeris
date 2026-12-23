import type { Metadata } from "next";
import { OrganisationScreen } from "@/screens/OrganisationScreen";
import { here } from "@/server/here";
import { text } from "@/text";
import { open, renameOrganisation } from "../actions";

export const metadata: Metadata = { title: text.organisation.title };

export default async function Page() {
  const { me, who } = await here();
  return (
    <OrganisationScreen
      key={who.organisationId}
      who={who}
      me={me}
      rename={renameOrganisation.bind(null, who.organisationId)}
      open={open}
    />
  );
}
