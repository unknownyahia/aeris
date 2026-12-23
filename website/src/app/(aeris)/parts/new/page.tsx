import { notFound } from "next/navigation";
import { AddPartScreen } from "@/screens/AddPartScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { addPart, checkNumber, findParts } from "../actions";

export const generateMetadata = titled(() => text.actions.addBattery);

type Props = { searchParams: Promise<{ model?: string }> };

export default async function Page({ searchParams }: Props) {
  const { model } = await searchParams;
  const { api, who, may, now } = await here();
  if (!may.includes("ASSET_ADD")) notFound();
  const types = await need(
    api.GET("/part-types", { params: { query: { category: "BATTERY", limit: 200 } } }),
  );
  const organisation = who.organisationId;
  return (
    <AddPartScreen
      {...{ who, may, now, model }}
      models={types.items}
      check={checkNumber.bind(null, organisation)}
      find={findParts.bind(null, organisation)}
      save={addPart.bind(null, organisation)}
    />
  );
}
