import { DroneScreen } from "@/screens/DroneScreen";
import { droneAt, here, need } from "@/server/here";

type At = { params: Promise<{ id: string }> };
export const generateMetadata = async ({ params }: At) => ({
  title: (await droneAt((await params).id)).code,
});

export default async function Page({ params }: At) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const path = { droneId: id };
  const [drone, history, integrity] = await Promise.all([
    droneAt(id),
    need(api.GET("/drones/{droneId}/history", { params: { path, query: { limit: 6 } } })),
    need(api.GET("/drones/{droneId}/integrity", { params: { path } })),
  ]);
  return <DroneScreen {...{ who, may, now, drone, integrity }} history={history.items} />;
}
