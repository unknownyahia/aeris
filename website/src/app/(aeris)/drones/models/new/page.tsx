import { notFound } from "next/navigation";
import { DroneModelScreen } from "@/screens/DroneModelScreen";
import { here } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { addDroneModel } from "../../actions";

export const generateMetadata = titled(() => text.droneModels.newTitle);

type Props = { searchParams: Promise<{ then?: string }> };

export default async function Page({ searchParams }: Props) {
  const { then } = await searchParams;
  const { who, may } = await here();
  if (!may.includes("SETUP")) notFound();
  return (
    <DroneModelScreen
      who={who}
      then={then === "drone" || then === "drones" ? then : undefined}
      save={addDroneModel.bind(null, who.organisationId)}
    />
  );
}
