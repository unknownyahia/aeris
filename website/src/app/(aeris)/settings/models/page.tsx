import { ModelsScreen } from "@/screens/ModelsScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.models.title);

type Props = { searchParams: Promise<{ after?: string }> };

export default async function Page({ searchParams }: Props) {
  const { after } = await searchParams;
  const { api, who, may } = await here();
  const query = { category: "BATTERY", limit: 60, ...(after ? { cursor: after } : {}) };
  const [{ items, next }, drones] = await Promise.all([
    need(api.GET("/part-types", { params: { query } })),
    need(api.GET("/drone-models")),
  ]);
  return <ModelsScreen {...{ who, may, next }} types={items} drones={drones.items} />;
}
