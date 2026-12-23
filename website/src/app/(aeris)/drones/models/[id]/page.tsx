import { notFound } from "next/navigation";
import { DroneModelScreen } from "@/screens/DroneModelScreen";
import { here, need } from "@/server/here";
import { titled } from "@/server/tongue";
import { text } from "@/text";
import { changeDroneModel } from "../../actions";

export const generateMetadata = titled(() => text.droneModels.title);

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { api, who, may } = await here();
  if (!may.includes("SETUP")) notFound();
  const { items } = await need(api.GET("/drone-models"));
  // Only the organisation that entered a model changes it.
  const model = items.find((m) => m.id === id && m.whose === "YOURS");
  if (!model) notFound();
  return (
    <DroneModelScreen
      {...{ who, model }}
      save={changeDroneModel.bind(null, who.organisationId, model.id, model.version)}
    />
  );
}
