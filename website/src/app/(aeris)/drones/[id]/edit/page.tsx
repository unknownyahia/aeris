import { notFound } from "next/navigation";
import { ChangeDroneScreen } from "@/screens/ChangeDroneScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { moveDrone, renameDrone, setDroneUse } from "../../actions";

export const generateMetadata = titled(() => text.actions.change);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may } = await here();
  if (!may.includes("ASSET_ADD") && !may.includes("FLEETS")) notFound();
  const [drone, fleets] = await Promise.all([
    need(api.GET("/drones/{droneId}", { params: { path: { droneId: id } } })),
    need(api.GET("/fleets")),
  ]);
  // A guest may change parts of it, and only the owner says what it is.
  if (drone.owner.id !== who.organisationId) notFound();
  const about = [who.organisationId, drone.id, drone.version] as const;
  return (
    <ChangeDroneScreen
      {...{ who, may, drone }}
      fleets={fleets.items}
      rename={renameDrone.bind(null, ...about)}
      move={moveDrone.bind(null, ...about)}
      use={setDroneUse.bind(null, ...about)}
    />
  );
}
