import { notFound } from "next/navigation";
import { recordMaintenance } from "../../actions";
import { MaintenanceScreen } from "@/screens/MaintenanceScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";

export const generateMetadata = titled(() => text.maintenance.title);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may } = await here();
  const drone = await need(api.GET("/drones/{droneId}", { params: { path: { droneId: id } } }));
  if (!may.includes("PART_CHANGE") || !drone.inUse) notFound();
  return (
    <MaintenanceScreen drone={drone} save={recordMaintenance.bind(null, who.organisationId, drone.id)} />
  );
}
