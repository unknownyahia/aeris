import { FlightScreen } from "@/screens/FlightScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.flight.fly);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may } = await here();
  const path = { droneId: id };
  const [drone, flight] = await Promise.all([
    need(api.GET("/drones/{droneId}", { params: { path } })),
    need(api.GET("/drones/{droneId}/flight", { params: { path } })),
  ]);
  return <FlightScreen {...{ who, may, drone, flight }} />;
}
