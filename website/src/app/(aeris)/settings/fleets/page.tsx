import type { Metadata } from "next";
import { FleetsScreen } from "@/screens/FleetsScreen";
import { here, need } from "@/server/here";
import { text } from "@/text";
import { addFleet, renameFleet } from "../actions";

export const metadata: Metadata = { title: text.fleets.title };

export default async function Page() {
  const { api, who, may } = await here();
  const { items } = await need(api.GET("/fleets"));
  return (
    <FleetsScreen
      {...{ who, may }}
      fleets={items}
      add={addFleet.bind(null, who.organisationId)}
      rename={renameFleet.bind(null, who.organisationId)}
    />
  );
}
