import type { PartSummary } from "@/api/types";
import { PartsScreen } from "@/screens/PartsScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.places.parts);

/** When something happened to a battery the last time. */
const last = (p: PartSummary) => [p.where.since ?? "", p.lastTestAt ?? ""].sort()[1];

export default async function Page() {
  const { api, who, now } = await here();
  const batteries = await need(api.GET("/parts", { params: { query: { category: "BATTERY", limit: 200 } } }));
  const changed = [...batteries.items].sort((a, b) => last(b).localeCompare(last(a))).slice(0, 5);
  return <PartsScreen {...{ who, now, batteries, changed }} />;
}
