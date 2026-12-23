import type { Metadata } from "next";
import { ProtocolsScreen } from "@/screens/ProtocolsScreen";
import { here, need } from "@/server/here";
import { text } from "@/text";
import { activateProtocol } from "../actions";

export const metadata: Metadata = { title: text.protocols.title };

export default async function Page() {
  const { api, who, may, now } = await here();
  const { items } = await need(api.GET("/test-protocols"));
  return (
    <ProtocolsScreen
      {...{ who, now, may }}
      protocols={items}
      activate={activateProtocol.bind(null, who.organisationId)}
    />
  );
}
