import { AddDroneScreen } from "@/screens/AddDroneScreen";
import { forNewDrones } from "@/server/new-drones";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { addDrone } from "../actions";

export const generateMetadata = titled(() => text.actions.addDrone);

type Props = { searchParams: Promise<{ model?: string; fleet?: string }> };

export default async function Page({ searchParams }: Props) {
  const data = await forNewDrones(searchParams);
  return <AddDroneScreen {...data} save={addDrone.bind(null, data.who.organisationId)} />;
}
