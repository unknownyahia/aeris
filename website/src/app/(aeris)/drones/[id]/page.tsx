import type { Metadata } from "next";
import { DroneScreen } from "@/screens/DroneScreen";
import { here, need } from "@/server/here";
import { text } from "@/text";

export const metadata: Metadata = { title: text.places.fleet };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may, now } = await here();
  const path = { droneId: id };
  const [drone, history, integrity] = await Promise.all([
    need(api.GET("/drones/{droneId}", { params: { path } })),
    need(api.GET("/drones/{droneId}/history", { params: { path, query: { limit: 6 } } })),
    need(api.GET("/drones/{droneId}/integrity", { params: { path } })),
  ]);
  return <DroneScreen {...{ who, may, now, drone, integrity }} history={history.items} />;
}
