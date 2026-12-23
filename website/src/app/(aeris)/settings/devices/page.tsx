import { DevicesScreen } from "@/screens/DevicesScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { addSource, changeSource } from "../actions";

export const generateMetadata = titled(() => text.devices.title);

export default async function Page() {
  const { api, who, may, now } = await here();
  const { items } = await need(api.GET("/sources"));
  return (
    <DevicesScreen
      {...{ who, now, may }}
      sources={items}
      add={addSource.bind(null, who.organisationId)}
      change={changeSource.bind(null, who.organisationId)}
    />
  );
}
