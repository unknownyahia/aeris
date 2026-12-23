import { ManyDronesScreen } from "@/screens/ManyDronesScreen";
import { forNewDrones } from "@/server/new-drones";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { addDrones } from "../actions";

export const generateMetadata = titled(() => text.manyDrones.title);

type Props = { searchParams: Promise<{ model?: string; fleet?: string }> };

export default async function Page({ searchParams }: Props) {
  const data = await forNewDrones(searchParams);
  return <ManyDronesScreen {...data} save={addDrones.bind(null, data.who.organisationId)} />;
}
