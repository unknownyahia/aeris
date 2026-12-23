import { SharedScreen } from "@/screens/SharedScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { endGrant, newPartnerCode } from "./actions";

export const generateMetadata = titled(() => text.shared.title);

export default async function Page() {
  const { api, who, may, now } = await here();
  const grants = (direction: "GIVEN" | "RECEIVED") =>
    need(api.GET("/access-grants", { params: { query: { direction, limit: 200 } } }));
  const [partners, given, received] = await Promise.all([
    need(api.GET("/partners")),
    grants("GIVEN"),
    grants("RECEIVED"),
  ]);
  return (
    <SharedScreen
      {...{ who, may, now, partners }}
      given={given.items}
      received={received.items}
      end={endGrant.bind(null, who.organisationId)}
      renew={newPartnerCode.bind(null, who.organisationId)}
    />
  );
}
